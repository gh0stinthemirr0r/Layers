use crate::models::{DiagnosticRun, TestStatus};
use std::fmt::Write as _;
use std::path::{Path, PathBuf};

pub fn export_run(data_dir: &Path, run: &DiagnosticRun, format: &str) -> Result<PathBuf, String> {
    let reports_dir = data_dir.join("reports");
    std::fs::create_dir_all(&reports_dir)
        .map_err(|e| format!("Failed to create reports directory: {e}"))?;

    let fmt_lower = format.to_lowercase();
    let filename = format!("layers_report_{}.{}", run.id, fmt_lower);
    let path = reports_dir.join(filename);

    match fmt_lower.as_str() {
        "json" => {
            let content = serde_json::to_string_pretty(run)
                .map_err(|e| format!("JSON encode error: {e}"))?;
            std::fs::write(&path, content).map_err(|e| e.to_string())?;
        }
        "csv" => {
            let bytes = build_csv(run)?;
            std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        }
        "md" | "markdown" => {
            let md = build_markdown(run);
            std::fs::write(&path, md).map_err(|e| e.to_string())?;
        }
        "html" => {
            let html = build_html(run);
            std::fs::write(&path, html).map_err(|e| e.to_string())?;
        }
        "pdf" => {
            let pdf = build_pdf(run);
            std::fs::write(&path, pdf).map_err(|e| e.to_string())?;
        }
        _ => return Err(format!("Unsupported export format: {format}")),
    }

    Ok(path)
}

pub fn build_csv(run: &DiagnosticRun) -> Result<Vec<u8>, String> {
    let mut wtr = csv::Writer::from_writer(Vec::new());
    wtr.write_record([
        "Layer",
        "Test Name",
        "Status",
        "Duration (ms)",
        "Latency (ms)",
        "Jitter (ms)",
        "Packet Loss (%)",
        "Reliability (%)",
        "Message",
    ])
    .map_err(|e| e.to_string())?;

    for res in &run.results {
        wtr.write_record([
            res.layer.to_string(),
            res.name.clone(),
            res.status.as_str().to_string(),
            format!("{:.2}", res.metrics.duration_ms),
            format!("{:.2}", res.metrics.latency_ms),
            format!("{:.2}", res.metrics.jitter_ms),
            format!("{:.2}", res.metrics.packet_loss_pct),
            format!("{:.1}", res.metrics.reliability_pct),
            res.message.clone(),
        ])
        .map_err(|e| e.to_string())?;
        for sub in &res.sub_results {
            wtr.write_record([
                format!("{}.sub", sub.layer),
                sub.name.clone(),
                sub.status.as_str().to_string(),
                format!("{:.2}", sub.metrics.duration_ms),
                format!("{:.2}", sub.metrics.latency_ms),
                format!("{:.2}", sub.metrics.jitter_ms),
                format!("{:.2}", sub.metrics.packet_loss_pct),
                format!("{:.1}", sub.metrics.reliability_pct),
                sub.message.clone(),
            ])
            .map_err(|e| e.to_string())?;
        }
    }
    wtr.into_inner().map_err(|e| e.to_string())
}

pub fn build_markdown(run: &DiagnosticRun) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "# Layers diagnostic report");
    let _ = writeln!(out);
    let _ = writeln!(out, "- **Run ID:** `{}`", run.id);
    let _ = writeln!(out, "- **Timestamp:** {}", run.started_at.to_rfc3339());
    let _ = writeln!(out, "- **Overall Status:** **{}**", run.overall_status.as_str());
    let _ = writeln!(out, "- **Health Score:** `{}/100`", run.health_score);
    let _ = writeln!(out, "- **Total Duration:** `{:.1} ms`", run.duration_ms);
    let _ = writeln!(out);

    for res in &run.results {
        let icon = match res.status {
            TestStatus::Passed => "PASS",
            TestStatus::Warning => "WARN",
            TestStatus::Failed => "FAIL",
            TestStatus::Mixed => "MIXED",
            TestStatus::Skipped => "SKIP",
        };
        let _ = writeln!(out, "## [{}] Layer {} — {}", icon, res.layer, res.name);
        let _ = writeln!(out, "> {}", res.message);
        let _ = writeln!(out);
        if !res.sub_results.is_empty() {
            let _ = writeln!(out, "| Probe | Status | Latency (ms) | Detail |");
            let _ = writeln!(out, "| --- | --- | ---: | --- |");
            for sub in &res.sub_results {
                let _ = writeln!(
                    out,
                    "| {} | {} | {:.1} | {} |",
                    sub.name,
                    sub.status.as_str(),
                    sub.metrics.latency_ms,
                    sub.message.replace('|', "/")
                );
            }
            let _ = writeln!(out);
        }
    }

    if let Some(ref sec) = run.security {
        let _ = writeln!(out, "## Security Assessment");
        let _ = writeln!(
            out,
            "- **Risk Score:** `{}/100` (Grade `{}`)",
            sec.risk_score, sec.grade
        );
        let _ = writeln!(out, "- **Open Local Ports:** {}", sec.open_ports.len());
        let _ = writeln!(out);
        for v in &sec.vulnerabilities {
            let _ = writeln!(
                out,
                "- **[{}] {}** — {} (*Fix:* {})",
                v.severity, v.title, v.detail, v.recommendation
            );
        }
    }

    out
}

/// Status wording shared with the app, where "Mixed" reads as "Partly failed".
fn status_label(status: &TestStatus) -> &'static str {
    match status {
        TestStatus::Mixed => "Partly failed",
        other => other.as_str(),
    }
}

pub fn build_html(run: &DiagnosticRun) -> String {
    let mut body = String::new();
    for res in &run.results {
        let class = match res.status {
            TestStatus::Passed => "ok",
            TestStatus::Warning => "warn",
            TestStatus::Failed | TestStatus::Mixed => "bad",
            TestStatus::Skipped => "idle",
        };
        let mut subs = String::new();
        for sub in &res.sub_results {
            let latency = if sub.metrics.latency_ms > 0.0 {
                format!("{:.1} ms", sub.metrics.latency_ms)
            } else {
                "–".to_string()
            };
            let _ = write!(
                subs,
                "<tr><td>{}</td><td>{}</td><td class='num'>{}</td><td>{}</td></tr>",
                esc(&sub.name),
                status_label(&sub.status),
                latency,
                esc(&sub.message)
            );
        }
        let table = if subs.is_empty() {
            String::new()
        } else {
            format!("<table><thead><tr><th>Check</th><th>Status</th><th class='num'>Latency</th><th>Detail</th></tr></thead><tbody>{subs}</tbody></table>")
        };
        let _ = write!(
            body,
            r#"<section class="{class}"><header><h2><span>{}</span> {}</h2><strong>{}</strong></header><p>{}</p>{table}</section>"#,
            res.layer,
            esc(&res.name),
            status_label(&res.status),
            esc(&res.message),
        );
    }

    if let Some(ref sec) = run.security {
        let mut rows = String::new();
        for v in &sec.vulnerabilities {
            let _ = write!(
                rows,
                "<tr><td>{}</td><td>{}</td><td>{}</td></tr>",
                esc(&v.severity),
                esc(&v.title),
                esc(&v.recommendation)
            );
        }
        let table = if rows.is_empty() {
            String::new()
        } else {
            format!("<table><thead><tr><th>Severity</th><th>Finding</th><th>What to do</th></tr></thead><tbody>{rows}</tbody></table>")
        };
        let _ = write!(
            body,
            r#"<section class="idle"><header><h2>Security</h2><strong>Grade {}</strong></header><p>Risk score {} out of 100, where lower is better. {} listening ports found.</p>{table}</section>"#,
            esc(&sec.grade),
            sec.risk_score,
            sec.open_ports.len()
        );
    }

    format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Layers diagnostic report, {date}</title>
<style>
:root{{--ink:#1c2325;--ink-2:#48545a;--ink-3:#5c686c;--line:#d6dcd8;--ok:#1b7447;--warn:#8a5200;--bad:#b3261e;--idle:#5c686c}}
*{{box-sizing:border-box}}
body{{margin:0;background:#e6eae7;color:var(--ink);font:14px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}}
main{{max-width:960px;margin:32px auto;padding:36px 40px;background:#fbfcfb;border:1px solid var(--line);border-radius:6px}}
h1,h2,dd{{font-family:Bahnschrift,"DIN Alternate","Segoe UI",sans-serif;font-weight:600}}
h1{{margin:0;font-size:26px}}
p{{margin:6px 0 0;color:var(--ink-2)}}
dl{{display:flex;flex-wrap:wrap;gap:12px 40px;margin:20px 0 28px}}
dt{{color:var(--ink-3);font-size:12px}}
dd{{margin:0;font-size:18px}}
section{{padding:20px 0 20px 16px;border-top:1px solid var(--line);box-shadow:inset 4px 0 0 var(--tone)}}
section.ok{{--tone:var(--ok)}}section.warn{{--tone:var(--warn)}}section.bad{{--tone:var(--bad)}}section.idle{{--tone:var(--idle)}}
section header{{display:flex;justify-content:space-between;align-items:baseline;gap:16px}}
section header strong{{color:var(--tone);white-space:nowrap}}
h2{{margin:0;font-size:17px}}
h2 span{{color:var(--ink-3)}}
table{{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}}
th,td{{padding:7px 12px 7px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere}}
th{{color:var(--ink-3);font-size:12px;font-weight:600}}
.num{{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}}
@media print{{body{{background:none}}main{{margin:0;padding:0;border:0;max-width:none}}section{{print-color-adjust:exact;-webkit-print-color-adjust:exact}}tr{{break-inside:avoid}}}}
</style></head><body><main>
<h1>Layers diagnostic report</h1>
<dl><div><dt>Started</dt><dd>{date}</dd></div><div><dt>Took</dt><dd>{took:.1} s</dd></div><div><dt>Result</dt><dd>{overall}</dd></div><div><dt>Health</dt><dd>{health}/100</dd></div></dl>
{body}
<p>Run ID: {id}</p>
</main></body></html>"#,
        date = run.started_at.format("%Y-%m-%d %H:%M:%S UTC"),
        took = run.duration_ms / 1000.0,
        overall = status_label(&run.overall_status),
        health = run.health_score,
        id = esc(&run.id),
    )
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Escapes text for a PDF string in WinAnsiEncoding, the encoding the fonts below declare.
fn pdf_esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(ch);
            }
            ' '..='~' => out.push(ch),
            '–' => out.push_str("\\226"),
            '—' => out.push_str("\\227"),
            '‘' => out.push_str("\\221"),
            '’' => out.push_str("\\222"),
            '“' => out.push_str("\\223"),
            '”' => out.push_str("\\224"),
            '•' => out.push_str("\\225"),
            '…' => out.push_str("\\205"),
            '€' => out.push_str("\\200"),
            '→' => out.push_str("->"),
            // Latin-1 letters and signs share their code with WinAnsiEncoding.
            '\u{a0}'..='\u{ff}' => {
                let _ = write!(out, "\\{:03o}", ch as u32);
            }
            _ => out.push('?'),
        }
    }
    out
}

/// Breaks text into lines that fit `width` points in Helvetica at `size` points.
/// Widths are rounded up per kind of character, so a line never runs off the page.
fn pdf_wrap(s: &str, size: f32, width: f32) -> Vec<String> {
    let char_width = |c: char| {
        size * match c {
            ' ' | '.' | ',' | ':' | ';' | '\'' | '|' | '!' | 'i' | 'j' | 'l' => 0.28,
            '(' | ')' | '[' | ']' | '-' | '/' | 'f' | 't' | 'r' | 'I' => 0.34,
            'm' | 'w' | 'M' | 'W' | '%' | '@' | '—' | '→' | '…' => 1.02,
            'A'..='Z' | '&' => 0.78,
            _ => 0.6,
        }
    };
    let mut lines = Vec::new();
    let mut line = String::new();
    let mut used = 0.0_f32;
    for word in s.split_whitespace() {
        let word_width: f32 = word.chars().map(char_width).sum();
        if !line.is_empty() {
            if used + char_width(' ') + word_width <= width {
                line.push(' ');
                used += char_width(' ');
            } else {
                lines.push(std::mem::take(&mut line));
                used = 0.0;
            }
        }
        // A word longer than the line, such as a long URL, is split where it reaches the edge.
        for ch in word.chars() {
            if used + char_width(ch) > width {
                lines.push(std::mem::take(&mut line));
                used = 0.0;
            }
            line.push(ch);
            used += char_width(ch);
        }
    }
    if !line.is_empty() {
        lines.push(line);
    }
    lines
}

/// Pure-Rust multi-page PDF 1.4 generator with Helvetica type and a status bar per layer.
pub fn build_pdf(run: &DiagnosticRun) -> Vec<u8> {
    let mut pages_content: Vec<String> = Vec::new();
    let mut cur = String::new();
    let flush_header = |buf: &mut String, page_num: usize| {
        let _ = writeln!(buf, "0.11 0.14 0.15 RG 1 w 40 746 m 572 746 l S");
        let _ = writeln!(buf, "BT /F2 18 Tf 0.11 0.14 0.15 rg 40 776 Td (Layers diagnostic report) Tj ET");
        let _ = writeln!(
            buf,
            "BT /F1 9 Tf 0.28 0.33 0.35 rg 40 757 Td ({}) Tj ET",
            pdf_esc(&format!(
                "{}  |  {}  |  Health {}/100  |  {}  |  Page {}",
                run.started_at.format("%Y-%m-%d %H:%M:%S UTC"),
                status_label(&run.overall_status),
                run.health_score,
                run.id,
                page_num
            ))
        );
    };

    let mut page_num = 1usize;
    flush_header(&mut cur, page_num);
    let mut y = 716.0_f32;

    let ensure_space = |needed: f32, y: &mut f32, cur: &mut String, pages: &mut Vec<String>, page_num: &mut usize| {
        if *y - needed < 54.0 {
            pages.push(std::mem::take(cur));
            *page_num += 1;
            flush_header(cur, *page_num);
            *y = 716.0;
        }
    };

    for res in &run.results {
        ensure_space(46.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
        let (cr, cg, cb) = match res.status {
            TestStatus::Passed => (0.11, 0.45, 0.28),
            TestStatus::Warning => (0.54, 0.32, 0.00),
            TestStatus::Failed | TestStatus::Mixed => (0.70, 0.15, 0.12),
            TestStatus::Skipped => (0.36, 0.41, 0.42),
        };
        let _ = writeln!(cur, "0.945 0.957 0.949 rg 40 {:.1} 532 22 re f", y - 6.0);
        let _ = writeln!(cur, "{:.2} {:.2} {:.2} rg 40 {:.1} 4 22 re f", cr, cg, cb, y - 6.0);
        let _ = writeln!(
            cur,
            "BT /F2 11 Tf 0.11 0.14 0.15 rg 52 {:.1} Td (Layer {}: {}) Tj ET",
            y,
            res.layer,
            pdf_esc(&res.name)
        );
        let _ = writeln!(
            cur,
            "BT /F2 9 Tf {:.2} {:.2} {:.2} rg 505 {:.1} Td ({}) Tj ET",
            cr,
            cg,
            cb,
            y,
            pdf_esc(status_label(&res.status))
        );
        y -= 20.0;

        for line in pdf_wrap(&res.message, 9.0, 512.0) {
            ensure_space(16.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
            let _ = writeln!(
                cur,
                "BT /F1 9 Tf 0.28 0.33 0.35 rg 52 {:.1} Td ({}) Tj ET",
                y,
                pdf_esc(&line)
            );
            y -= 12.0;
        }
        y -= 3.0;

        for sub in &res.sub_results {
            let sub_line = format!(
                "{}  {}{}: {}",
                status_label(&sub.status),
                sub.name,
                if sub.metrics.latency_ms > 0.0 {
                    format!(" ({:.1} ms)", sub.metrics.latency_ms)
                } else {
                    String::new()
                },
                sub.message
            );
            for (i, line) in pdf_wrap(&sub_line, 8.0, 490.0).iter().enumerate() {
                ensure_space(16.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
                let _ = writeln!(
                    cur,
                    "BT /F1 8 Tf 0.36 0.41 0.42 rg {} {:.1} Td ({}) Tj ET",
                    if i == 0 { 62 } else { 74 },
                    y,
                    pdf_esc(line)
                );
                y -= 11.0;
            }
            y -= 1.5;
        }
        y -= 13.0;
    }

    if let Some(ref sec) = run.security {
        ensure_space(60.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
        let _ = writeln!(cur, "0.945 0.957 0.949 rg 40 {:.1} 532 22 re f", y - 6.0);
        let _ = writeln!(
            cur,
            "BT /F2 11 Tf 0.11 0.14 0.15 rg 52 {:.1} Td (Security: grade {}, risk score {}/100) Tj ET",
            y,
            pdf_esc(&sec.grade),
            sec.risk_score
        );
        y -= 22.0;
        for v in &sec.vulnerabilities {
            let line = format!("{}: {}. {}", v.severity, v.title, v.recommendation);
            for (i, line) in pdf_wrap(&line, 8.5, 500.0).iter().enumerate() {
                ensure_space(18.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
                let _ = writeln!(
                    cur,
                    "BT /F1 8.5 Tf 0.28 0.33 0.35 rg {} {:.1} Td ({}) Tj ET",
                    if i == 0 { 52 } else { 64 },
                    y,
                    pdf_esc(line)
                );
                y -= 11.5;
            }
            y -= 2.5;
        }
    }

    pages_content.push(cur);

    // Assemble PDF objects
    let mut pdf = Vec::<u8>::new();
    let mut offsets = Vec::<usize>::new();
    pdf.extend_from_slice(b"%PDF-1.4\n");

    let push_obj = |pdf: &mut Vec<u8>, offsets: &mut Vec<usize>, id: usize, body: &[u8]| {
        offsets.push(pdf.len());
        let header = format!("{} 0 obj\n", id);
        pdf.extend_from_slice(header.as_bytes());
        pdf.extend_from_slice(body);
        pdf.extend_from_slice(b"\nendobj\n");
    };

    let num_pages = pages_content.len();
    let font_regular_id = 3;
    let font_bold_id = 4;
    let first_page_id = 5;

    let kids: Vec<String> = (0..num_pages)
        .map(|i| format!("{} 0 R", first_page_id + i * 2))
        .collect();

    push_obj(&mut pdf, &mut offsets, 1, b"<< /Type /Catalog /Pages 2 0 R >>");
    push_obj(
        &mut pdf,
        &mut offsets,
        2,
        format!("<< /Type /Pages /Kids [{}] /Count {} >>", kids.join(" "), num_pages).as_bytes(),
    );
    push_obj(
        &mut pdf,
        &mut offsets,
        font_regular_id,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    );
    push_obj(
        &mut pdf,
        &mut offsets,
        font_bold_id,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    );

    for (i, stream) in pages_content.iter().enumerate() {
        let page_id = first_page_id + i * 2;
        let content_id = page_id + 1;
        let page_body = format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 {} 0 R /F2 {} 0 R >> >> /Contents {} 0 R >>",
            font_regular_id, font_bold_id, content_id
        );
        push_obj(&mut pdf, &mut offsets, page_id, page_body.as_bytes());
        let content_body = format!(
            "<< /Length {} >>\nstream\n{}endstream",
            stream.len(),
            stream
        );
        push_obj(&mut pdf, &mut offsets, content_id, content_body.as_bytes());
    }

    let xref_offset = pdf.len();
    let total_objs = offsets.len() + 1;
    let xref_header = format!("xref\n0 {}\n", total_objs);
    pdf.extend_from_slice(xref_header.as_bytes());
    pdf.extend_from_slice(b"0000000000 65535 f \n");
    for off in &offsets {
        let line = format!("{:010} 00000 n \n", off);
        pdf.extend_from_slice(line.as_bytes());
    }
    let trailer = format!(
        "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
        total_objs, xref_offset
    );
    pdf.extend_from_slice(trailer.as_bytes());
    pdf
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{TestMetrics, TestResult};
    use chrono::Utc;

    fn sample_run() -> DiagnosticRun {
        let now = Utc::now();
        DiagnosticRun {
            id: "test_run_01".into(),
            started_at: now,
            ended_at: now,
            duration_ms: 420.5,
            selected_layers: vec![1, 3],
            overall_status: TestStatus::Passed,
            health_score: 94,
            results: vec![TestResult {
                layer: 3,
                name: "Network Layer".into(),
                status: TestStatus::Passed,
                message: "ICMP avg 12.3ms, loss 0%".into(),
                start_time: now,
                end_time: now,
                metrics: TestMetrics {
                    latency_ms: 12.3,
                    reliability_pct: 100.0,
                    ..Default::default()
                },
                sub_results: vec![],
                diagnostics: None,
            }],
            security: None,
        }
    }

    #[test]
    fn generates_valid_pdf_csv_html_md() {
        let run = sample_run();
        let pdf = build_pdf(&run);
        assert!(pdf.starts_with(b"%PDF-1.4"));
        assert!(pdf.ends_with(b"%%EOF\n"));
        assert!(build_csv(&run).unwrap().len() > 20);
        assert!(build_html(&run).contains("Layers diagnostic report"));
        assert!(build_markdown(&run).contains("94/100"));
    }

    #[test]
    fn pdf_text_is_ascii_and_keeps_punctuation() {
        assert_eq!(pdf_esc("healthy — avg (5) \\ é"), "healthy \\227 avg \\(5\\) \\\\ \\351");
        let mut run = sample_run();
        run.results[0].message = "3/3 healthy — avg 12ms · “ok” 日本".into();
        assert!(build_pdf(&run).is_ascii());
        assert_eq!(pdf_esc("25ms → 1.1.1.1"), "25ms -> 1.1.1.1");
    }

    #[test]
    fn long_pdf_text_wraps_without_losing_any() {
        let text = format!("Wireless link UP (1.2 Gbps) | RX 38.15 GB {} end", "x".repeat(300));
        let lines = pdf_wrap(&text, 8.0, 490.0);
        assert!(lines.len() > 2);
        assert_eq!(lines.concat().replace(' ', ""), text.replace(' ', ""));
        // Every check is printed, on as many pages as it takes.
        let mut run = sample_run();
        let check = run.results[0].clone();
        run.results[0].sub_results = vec![check; 80];
        let pdf = String::from_utf8(build_pdf(&run)).unwrap();
        assert_eq!(pdf.matches("ICMP avg 12.3ms, loss 0%").count(), 81);
        assert!(pdf.contains("/Count 2"));
    }
}

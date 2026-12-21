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
    let _ = writeln!(out, "# LAYERS v2 — OSI Diagnostic Report");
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

pub fn build_html(run: &DiagnosticRun) -> String {
    let mut rows = String::new();
    for res in &run.results {
        let color = match res.status {
            TestStatus::Passed => "#34d399",
            TestStatus::Warning => "#fbbf24",
            TestStatus::Failed => "#fb7185",
            TestStatus::Mixed => "#f97316",
            TestStatus::Skipped => "#94a3b8",
        };
        let mut subs = String::new();
        for sub in &res.sub_results {
            let _ = write!(
                subs,
                "<tr><td>{}</td><td>{}</td><td class='num'>{:.1} ms</td><td>{}</td></tr>",
                esc(&sub.name),
                sub.status.as_str(),
                sub.metrics.latency_ms,
                esc(&sub.message)
            );
        }
        let _ = write!(
            rows,
            r#"<section class="card"><header><h2>L{} · {}</h2><span class="badge" style="color:{};border-color:{}">{}</span></header><p>{}</p>{}</section>"#,
            res.layer,
            esc(&res.name),
            color,
            color,
            res.status.as_str(),
            esc(&res.message),
            if subs.is_empty() {
                String::new()
            } else {
                format!("<table><thead><tr><th>Probe</th><th>Status</th><th>Latency</th><th>Detail</th></tr></thead><tbody>{}</tbody></table>", subs)
            }
        );
    }

    format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><title>LAYERS Report {}</title>
<style>
body{{margin:0;padding:32px;background:#060911;color:#e2e8f0;font-family:Inter,system-ui,sans-serif}}
.wrap{{max-width:1040px;margin:0 auto}}
.hero{{display:flex;justify-content:space-between;align-items:center;padding:24px 28px;border-radius:16px;background:rgba(15,23,42,.8);border:1px solid rgba(56,189,248,.22);margin-bottom:24px}}
h1{{margin:0;font-size:28px;letter-spacing:.08em;color:#e0f2fe}}
.meta{{color:#94a3b8;font-size:13px;margin-top:6px}}
.score{{font-size:40px;font-weight:700;color:#38bdf8}}
.card{{background:rgba(15,23,42,.65);border:1px solid rgba(148,163,184,.16);border-radius:14px;padding:18px 22px;margin-bottom:16px}}
.card header{{display:flex;justify-content:space-between;align-items:center}}
.card h2{{margin:0;font-size:16px;color:#f1f5f9}}
.badge{{font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid;text-transform:uppercase;letter-spacing:.06em}}
table{{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}}
th,td{{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(148,163,184,.1)}}
th{{color:#94a3b8;font-weight:600}}
.num{{text-align:right;font-variant-numeric:tabular-nums}}
</style></head><body><div class="wrap">
<div class="hero"><div><h1>LAYERS v2</h1><div class="meta">Run {} · {} · {:.1} ms</div></div><div class="score">{}/100</div></div>
{}
</div></body></html>"#,
        esc(&run.id),
        esc(&run.id),
        run.started_at.format("%Y-%m-%d %H:%M:%S UTC"),
        run.duration_ms,
        run.health_score,
        rows
    )
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn pdf_esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let safe = if ch.is_ascii() && (ch as u8) >= 32 {
            ch
        } else {
            '?'
        };
        match safe {
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\\' => out.push_str("\\\\"),
            c => out.push(c),
        }
    }
    out
}

/// Pure-Rust multi-page PDF 1.4 generator with Helvetica typography and colored status indicators.
pub fn build_pdf(run: &DiagnosticRun) -> Vec<u8> {
    let mut pages_content: Vec<String> = Vec::new();
    let mut cur = String::new();
    let flush_header = |buf: &mut String, page_num: usize| {
        // Dark obsidian top banner
        let _ = writeln!(buf, "0.04 0.06 0.12 rg 36 742 540 62 re f");
        let _ = writeln!(buf, "0.22 0.74 0.97 RG 1.2 w 36 742 m 576 742 l S");
        let _ = writeln!(buf, "BT /F2 18 Tf 0.88 0.95 1 rg 52 778 Td (LAYERS v2 — OSI DIAGNOSTIC REPORT) Tj ET");
        let _ = writeln!(
            buf,
            "BT /F1 9 Tf 0.58 0.68 0.82 rg 52 758 Td (Run {}  |  {}  |  Health {}/100  |  Page {}) Tj ET",
            pdf_esc(&run.id),
            pdf_esc(&run.started_at.format("%Y-%m-%d %H:%M:%S UTC").to_string()),
            run.health_score,
            page_num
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
            TestStatus::Passed => (0.10, 0.72, 0.50),
            TestStatus::Warning => (0.90, 0.62, 0.10),
            TestStatus::Failed => (0.88, 0.25, 0.36),
            TestStatus::Mixed => (0.92, 0.45, 0.12),
            TestStatus::Skipped => (0.48, 0.54, 0.64),
        };
        let _ = writeln!(cur, "0.95 0.97 0.99 rg 40 {:.1} 532 22 re f", y - 6.0);
        let _ = writeln!(cur, "{:.2} {:.2} {:.2} rg 40 {:.1} 5 22 re f", cr, cg, cb, y - 6.0);
        let _ = writeln!(
            cur,
            "BT /F2 11 Tf 0.08 0.12 0.18 rg 54 {:.1} Td (Layer {}: {}) Tj ET",
            y,
            res.layer,
            pdf_esc(&res.name)
        );
        let _ = writeln!(
            cur,
            "BT /F2 9 Tf {:.2} {:.2} {:.2} rg 512 {:.1} Td ({}) Tj ET",
            cr,
            cg,
            cb,
            y,
            pdf_esc(res.status.as_str())
        );
        y -= 20.0;

        let msg_trunc: String = res.message.chars().take(102).collect();
        let _ = writeln!(
            cur,
            "BT /F1 9 Tf 0.25 0.30 0.38 rg 52 {:.1} Td ({}) Tj ET",
            y,
            pdf_esc(&msg_trunc)
        );
        y -= 15.0;

        for sub in res.sub_results.iter().take(12) {
            ensure_space(16.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
            let sub_line = format!(
                "- [{}] {} ({:.1}ms): {}",
                sub.status.as_str(),
                sub.name,
                sub.metrics.latency_ms,
                sub.message.chars().take(68).collect::<String>()
            );
            let _ = writeln!(
                cur,
                "BT /F1 8 Tf 0.32 0.38 0.46 rg 62 {:.1} Td ({}) Tj ET",
                y,
                pdf_esc(&sub_line)
            );
            y -= 12.5;
        }
        y -= 10.0;
    }

    if let Some(ref sec) = run.security {
        ensure_space(60.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
        let _ = writeln!(cur, "0.94 0.95 0.98 rg 40 {:.1} 532 22 re f", y - 6.0);
        let _ = writeln!(
            cur,
            "BT /F2 11 Tf 0.08 0.12 0.18 rg 52 {:.1} Td (Security Assessment — Risk {}/100  Grade {}) Tj ET",
            y,
            sec.risk_score,
            pdf_esc(&sec.grade)
        );
        y -= 22.0;
        for v in sec.vulnerabilities.iter().take(10) {
            ensure_space(18.0, &mut y, &mut cur, &mut pages_content, &mut page_num);
            let line = format!("[{}] {} — {}", v.severity, v.title, v.recommendation);
            let trunc: String = line.chars().take(104).collect();
            let _ = writeln!(
                cur,
                "BT /F1 8.2 Tf 0.32 0.25 0.28 rg 52 {:.1} Td ({}) Tj ET",
                y,
                pdf_esc(&trunc)
            );
            y -= 13.0;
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
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    );
    push_obj(
        &mut pdf,
        &mut offsets,
        font_bold_id,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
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
        assert!(build_html(&run).contains("LAYERS v2"));
        assert!(build_markdown(&run).contains("94/100"));
    }
}

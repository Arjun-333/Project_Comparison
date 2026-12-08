import io
from typing import Any
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import System, MetricDefinition, EvaluationRun, MetricValue

# Canonical M1-M31 institutional metric order
INSTITUTIONAL_CODE_MAP: dict[str, tuple[str, int]] = {
    "emb_latency": ("M1", 1),
    "index_size": ("M2", 2),
    "ret_latency": ("M3", 3),
    "query_context_cos_sim": ("M4", 4),
    "gold_context_alignment": ("M4b", 5),
    "recall_at_5": ("M5", 6),
    "rouge_1_f1": ("M6", 7),
    "rouge_2_f1": ("M7", 8),
    "rouge_l_f1": ("M8", 9),
    "context_words": ("M9", 10),
    "bleu_score": ("M10", 11),
    "meteor": ("M11", 12),
    "bertscore_f1": ("M12", 13),
    "factual_deviation": ("M13", 14),
    "faithfulness_judge": ("M14", 15),
    "gt_coverage": ("M15", 16),
    "e2e_latency": ("M16", 17),
    "throughput_qps": ("M17", 18),
    "cpu_usage": ("M18", 19),
    "ram_usage": ("M19", 20),
    "citation_accuracy": ("M20", 21),
    "terminology_precision": ("M21", 22),
    "precedent_match": ("M22", 23),
    "reg_alignment": ("M23", 24),
    "bias_score": ("M24", 25),
    "ttft": ("M25", 26),
    "prefill_latency": ("M26", 27),
    "tokens_per_sec": ("M27", 28),
    "recall_at_10": ("M28", 29),
    "mrr": ("M29", 30),
    "ndcg_at_10": ("M30", 31),
    "precision_at_5": ("M31", 32),
}

PCT_ENCODED_METRICS = {
    "recall_at_10", "recall_at_5", "precision_at_5", "meteor",
    "rouge_l_f1", "rouge_1_f1", "rouge_2_f1", "bleu_4", "bleu_score",
    "bertscore_f1", "faithfulness_judge", "reg_alignment",
    "terminology_precision", "bias_score", "factual_deviation",
    "gt_coverage", "precedent_match",
}


def _normalize_value(system_name: str, metric_code: str, unit: str, raw: float) -> float:
    if system_name in ("AILQA", "LexRAG") and metric_code in PCT_ENCODED_METRICS and unit == "0-1":
        return raw / 100.0
    if unit in ("0-1", "score") and raw > 1.0:
        return raw / 100.0
    return raw


def _format_cell_value(raw: float | None, unit: str) -> str | float:
    if raw is None:
        return "—"
    if unit == "percent":
        return f"{raw:.2f}%"
    if unit == "seconds":
        return round(raw, 4)
    if unit == "count":
        return int(round(raw)) if abs(raw - round(raw)) < 1e-6 else round(raw, 2)
    return round(raw, 4)


def _style_sheet(ws, header_row: int = 1, freeze_cell: str = "D2"):
    header_fill = PatternFill(start_color="0D0D0D", end_color="0D0D0D", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFC700")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    thin_side = Side(border_style="thin", color="E2E8F0")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    max_row = ws.max_row
    max_col = ws.max_column

    for col_idx in range(1, max_col + 1):
        cell = ws.cell(row=header_row, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = cell_border

    ws.row_dimensions[header_row].height = 28

    for row_idx in range(header_row + 1, max_row + 1):
        is_zebra = (row_idx - header_row) % 2 == 0
        for col_idx in range(1, max_col + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            if not cell.fill or cell.fill.fill_type is None:
                if is_zebra:
                    cell.fill = zebra_fill
            if not cell.font or cell.font.name != "Calibri":
                cell.font = Font(name="Calibri", size=10, color="0F172A")
            cell.border = cell_border
            if col_idx >= 7:
                cell.alignment = Alignment(horizontal="right", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    for col_idx in range(1, max_col + 1):
        max_len = 0
        for row_idx in range(1, max_row + 1):
            val = ws.cell(row=row_idx, column=col_idx).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
        ws.column_dimensions[get_column_letter(col_idx)].width = min(max(max_len + 4, 10), 38)

    ws.freeze_panes = freeze_cell
    if max_row >= header_row and max_col >= 1:
        ws.auto_filter.ref = f"A{header_row}:{get_column_letter(max_col)}{max_row}"


def build_evaluation_excel(db: Session) -> io.BytesIO:
    metrics = db.execute(select(MetricDefinition)).scalars().all()
    metrics.sort(
        key=lambda m: (
            0 if m.metric_id in INSTITUTIONAL_CODE_MAP else 1,
            INSTITUTIONAL_CODE_MAP.get(m.metric_id, ("", 999))[1],
            m.id,
        )
    )

    runs = (
        db.execute(
            select(EvaluationRun)
            .options(joinedload(EvaluationRun.system))
            .order_by(EvaluationRun.system_id.asc(), EvaluationRun.id.asc())
        )
        .scalars()
        .all()
    )

    mvs = db.execute(
        select(MetricValue, MetricDefinition.metric_id)
        .join(MetricDefinition, MetricValue.metric_id == MetricDefinition.id)
    ).all()

    run_metrics: dict[int, dict[str, float]] = {}
    for mv, m_code in mvs:
        run_metrics.setdefault(mv.run_id, {})[m_code] = mv.value

    wb = Workbook()

    # ── SHEET 1: 31-Metric Comparison ─────────────────────────────────────────
    ws_comp = wb.active
    ws_comp.title = "31-Metric Comparison"
    ws_comp.append([
        "KPI", "Metric ID", "Metric Name", "Category", "Unit", "Direction",
        "LexVed Best", "LexVed Run",
        "LexRAG Best", "LexRAG Run",
        "AILQA Best", "AILQA Run",
        "Leader", "Margin"
    ])

    lexved_win_fill = PatternFill(start_color="0D0D0D", end_color="0D0D0D", fill_type="solid")
    lexved_win_font = Font(name="Calibri", size=10, bold=True, color="FFC700")
    other_win_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
    other_win_font = Font(name="Calibri", size=10, bold=True, color="0F172A")

    for m in metrics:
        kpi_code = INSTITUTIONAL_CODE_MAP.get(m.metric_id, ("—", 999))[0]
        is_directional = m.direction in ("higher", "lower")

        best_by_sys: dict[str, dict[str, Any]] = {}
        for r in runs:
            s_name = r.system.name if r.system else ""
            val = run_metrics.get(r.id, {}).get(m.metric_id)
            if val is None:
                continue
            if val == 0 and m.metric_id in ("cpu_usage", "tokens_per_sec"):
                continue

            norm = _normalize_value(s_name, m.metric_id, m.unit, val)
            cur = best_by_sys.get(s_name)
            is_better = cur is None or (norm < cur["norm"] if m.direction == "lower" else norm > cur["norm"])
            if is_better:
                best_by_sys[s_name] = {"system": s_name, "run_id": r.run_id, "raw": val, "norm": norm}

        leader = "—"
        margin = "—"
        if is_directional and best_by_sys:
            ranked = sorted(
                best_by_sys.values(),
                key=lambda x: x["norm"],
                reverse=(m.direction == "higher"),
            )
            winner = ranked[0]
            leader = winner["system"]
            if len(ranked) > 1:
                diff = abs(winner["norm"] - ranked[1]["norm"])
                if m.unit == "percent":
                    margin = f"{'+' if m.direction == 'higher' else '-'}{diff:.2f}%"
                elif m.unit == "seconds":
                    margin = f"-{diff:.4f}s"
                elif m.unit == "tokens/s":
                    margin = f"+{diff:.2f} tok/s"
                else:
                    margin = f"{'+' if m.direction == 'higher' else '-'}{diff:.4f}"
            elif leader == "LexVed":
                margin = "LexVed-only"

        lv = best_by_sys.get("LexVed")
        lr = best_by_sys.get("LexRAG")
        aq = best_by_sys.get("AILQA")

        ws_comp.append([
            kpi_code,
            m.metric_id,
            m.name,
            m.category,
            m.unit,
            m.direction,
            _format_cell_value(lv["raw"], m.unit) if lv else "—",
            lv["run_id"] if lv else "—",
            _format_cell_value(lr["raw"], m.unit) if lr else "—",
            lr["run_id"] if lr else "—",
            _format_cell_value(aq["raw"], m.unit) if aq else "—",
            aq["run_id"] if aq else "—",
            leader,
            margin,
        ])

        leader_cell = ws_comp.cell(row=ws_comp.max_row, column=13)
        leader_cell.alignment = Alignment(horizontal="center", vertical="center")
        if leader == "LexVed":
            leader_cell.fill = lexved_win_fill
            leader_cell.font = lexved_win_font
        elif leader in ("LexRAG", "AILQA"):
            leader_cell.fill = other_win_fill
            leader_cell.font = other_win_font

    _style_sheet(ws_comp, header_row=1, freeze_cell="D2")

    # ── SHEETS 2, 3, 4: Individual System Sheets ──────────────────────────────
    for sys_name, sheet_title in [
        ("LexVed", "LexVed (31 Metrics)"),
        ("LexRAG", "LexRAG (31 Metrics)"),
        ("AILQA", "AILQA (31 Metrics)"),
    ]:
        ws_sys = wb.create_sheet(title=sheet_title)
        sys_runs = [r for r in runs if r.system and r.system.name == sys_name]

        headers = ["KPI", "Metric ID", "Metric Name", "Category", "Unit", "Direction"]
        for r in sys_runs:
            label = f"{r.run_id}\n({r.model_name})" if r.model_name else r.run_id
            headers.append(label)
        headers.extend([f"Best {sys_name}", "Best Run"])
        ws_sys.append(headers)

        for m in metrics:
            kpi_code = INSTITUTIONAL_CODE_MAP.get(m.metric_id, ("—", 999))[0]
            row_vals: list[Any] = [kpi_code, m.metric_id, m.name, m.category, m.unit, m.direction]

            best_val = None
            best_norm = None
            best_run_id = "—"

            for r in sys_runs:
                val = run_metrics.get(r.id, {}).get(m.metric_id)
                row_vals.append(_format_cell_value(val, m.unit))
                if val is not None:
                    if val == 0 and m.metric_id in ("cpu_usage", "tokens_per_sec"):
                        continue
                    norm = _normalize_value(sys_name, m.metric_id, m.unit, val)
                    if best_norm is None or (norm < best_norm if m.direction == "lower" else norm > best_norm):
                        best_norm = norm
                        best_val = val
                        best_run_id = r.run_id

            row_vals.append(_format_cell_value(best_val, m.unit))
            row_vals.append(best_run_id)
            ws_sys.append(row_vals)

        _style_sheet(ws_sys, header_row=1, freeze_cell="D2")
        ws_sys.row_dimensions[1].height = 36

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output

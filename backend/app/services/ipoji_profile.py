"""
Full structured IPO company profile extractor from IPOJi public pages.
Single HTTP fetch per IPO, cached in memory for 6 hours so repeat opens are <5ms.
Zero extra dependencies (pure stdlib re + httpx).
"""
import json
import re
from typing import Any, Dict, List, Optional

import httpx

from app.core.cache import cache


def _strip_tags(raw: str) -> str:
    txt = re.sub(r"<script[^>]*>.*?</script>", " ", raw, flags=re.S | re.I)
    txt = re.sub(r"<style[^>]*>.*?</style>", " ", txt, flags=re.S | re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = txt.replace("&amp;", "&").replace("&nbsp;", " ").replace("&#8377;", "₹").replace("&lt;", "<").replace("&gt;", ">")
    return re.sub(r"\s+", " ", txt).strip()


def _parse_table_rows(section_html: str) -> List[List[str]]:
    rows: List[List[str]] = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", section_html, re.S | re.I):
        cells = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S | re.I)
        cleaned = [_strip_tags(c) for c in cells]
        if any(cleaned):
            rows.append(cleaned)
    return rows


def _section_slice(html: str, anchor_id: str, max_len: int = 12000) -> str:
    m = re.search(rf'id=["\']{re.escape(anchor_id)}["\']', html, re.I)
    if not m:
        return ""
    start = m.start()
    chunk = html[start : start + max_len]
    # Stop at the next major <section ...> tag if one starts well after ours
    m_next = re.search(r"<section\b", chunk[200:], re.I)
    if m_next:
        chunk = chunk[: 200 + m_next.start()]
    return chunk


def parse_ipoji_full_profile(html: str) -> Dict[str, Any]:
    profile: Dict[str, Any] = {}

    # 1. IPO Key Details (<dl class="detail-list"> inside #ipo-key-details)
    det_html = _section_slice(html, "ipo-key-details", 12000) or _section_slice(html, "details", 12000)
    details: List[Dict[str, str]] = []
    if det_html:
        for dt_raw, dd_raw in re.findall(r"<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", det_html, re.S | re.I):
            k = _strip_tags(dt_raw)
            v = _strip_tags(dd_raw)
            if k and v and len(k) <= 45 and len(v) <= 220:
                details.append({"label": k, "value": v})
        if not details:
            for row in _parse_table_rows(det_html):
                if len(row) >= 2 and row[0] and row[1] and row[0].lower() != "application":
                    details.append({"label": row[0], "value": row[1]})
    profile["details"] = details[:14]

    # 2. Market Lot Size table
    lot_html = _section_slice(html, "market-lot-size", 8000)
    lot_sizes: List[Dict[str, str]] = []
    if lot_html:
        rows = _parse_table_rows(lot_html)
        for row in rows[1:] if len(rows) > 1 else []:
            if len(row) >= 4 and row[0]:
                lot_sizes.append(
                    {
                        "application": row[0],
                        "lots": row[1],
                        "shares": row[2],
                        "amount": row[3],
                    }
                )
    profile["lot_sizes"] = lot_sizes[:8]

    # 3. Reservation JSON + Table
    res_chart: Dict[str, float] = {}
    m_res = re.search(r'\{"anchor"\s*:\s*[\d.]+\s*,[^}]+\}', html)
    if m_res:
        try:
            raw_obj = json.loads(m_res.group(0))
            if isinstance(raw_obj, dict):
                res_chart = {k: float(v) for k, v in raw_obj.items() if isinstance(v, (int, float)) and float(v) > 0}
        except Exception:
            pass
    res_html = _section_slice(html, "ipo-reservation", 10000)
    res_rows: List[Dict[str, str]] = []
    if res_html:
        rows = _parse_table_rows(res_html)
        for row in rows[1:] if len(rows) > 1 else []:
            if len(row) >= 2 and row[0]:
                res_rows.append(
                    {
                        "category": row[0],
                        "shares": row[1],
                        "max_allottees": row[2] if len(row) >= 3 else "",
                    }
                )
    profile["reservation"] = {"chart": res_chart, "rows": res_rows[:10]}

    # 4. Valuations (Earnings / Returns / Fundamentals — semantic <section class="v-group">)
    m_val = re.search(r'id=["\']valuations["\']', html, re.I)
    val_metrics: List[Dict[str, str]] = []
    if m_val:
        val_html = html[m_val.start() : m_val.start() + 14000]
        # Stop at financials section if present
        m_end = re.search(r'id=["\']financials["\']', val_html, re.I)
        if m_end:
            val_html = val_html[: m_end.start()]
        for grp_m in re.finditer(r'<section[^>]+class=["\'][^"\']*v-group[^"\']*["\'][^>]*>(.*?)</section>', val_html, re.S | re.I):
            g_html = grp_m.group(1)
            m_title = re.search(r"<h4[^>]*>(.*?)</h4>", g_html, re.S | re.I)
            grp_name = _strip_tags(m_title.group(1)).lower() if m_title else "metrics"
            for dt_raw, dd_raw in re.findall(r"<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", g_html, re.S | re.I):
                k = _strip_tags(dt_raw)
                v = _strip_tags(dd_raw)
                if k and v:
                    val_metrics.append({"group": grp_name, "label": k, "value": v})
    profile["valuations"] = val_metrics

    # 5. About the Company (multi-paragraph)
    about_html = _section_slice(html, "about", 8000)
    paragraphs: List[str] = []
    if about_html:
        for p in re.findall(r"<p[^>]*>(.*?)</p>", about_html, re.S | re.I):
            pt = _strip_tags(p)
            if len(pt) >= 45 and "ipo" not in pt[:20].lower():
                paragraphs.append(pt)
    profile["about"] = paragraphs[:6]

    # 6. Promoters & Pre/Post Holding
    prom_text = ""
    pre_hold = None
    post_hold = None
    m_pr = re.search(r"Promoter\(s\)(.*?)(?:Issue Objectives|Anchor Investors|<section\b)", html, re.S | re.I)
    if m_pr:
        pt = _strip_tags(m_pr.group(1))
        m_pre = re.search(r"Pre[- ]?Issue\s*Holding\s*([\d.]+%)", pt, re.I)
        m_post = re.search(r"Post[- ]?Issue\s*Holding\s*([\d.]+%)", pt, re.I)
        if m_pre:
            pre_hold = m_pre.group(1)
        if m_post:
            post_hold = m_post.group(1)
        clean_pt = re.sub(r"Pre[- ]?Issue\s*Holding.*", "", pt, flags=re.I).strip()
        if 15 <= len(clean_pt) <= 600:
            prom_text = clean_pt
    profile["promoters"] = {"text": prom_text, "pre_holding": pre_hold, "post_holding": post_hold}

    # 7. Issue Objectives (<dd id="issue-objective-N"> or <li>)
    objectives: List[str] = []
    for dd_raw in re.findall(r'<dd[^>]+id=["\']issue-objective-\d+["\'][^>]*>(.*?)</dd>', html, re.S | re.I):
        lt = _strip_tags(dd_raw)
        if 8 <= len(lt) <= 320:
            objectives.append(lt)
    if not objectives:
        m_obj = re.search(r"Issue Objectives</h\d>(.*?)(?:Anchor Investors|Peers Comparison|Strengths|</div>\s*</div>)", html, re.S | re.I)
        if m_obj:
            for li in re.findall(r"<(?:li|dd)[^>]*>(.*?)</(?:li|dd)>", m_obj.group(1), re.S | re.I):
                lt = _strip_tags(li)
                if 10 <= len(lt) <= 280:
                    objectives.append(lt)
    profile["objectives"] = objectives[:8]

    # 8. Anchor Investors (matches "<p>...has allocated ... to anchor investors...</p>")
    anchor_paras: List[str] = []
    m_anc = re.search(r"<p[^>]*>((?:(?!</p>).)*?allocated(?:(?!</p>).)*?anchor\s+investors(?:(?!</p>).)*?)</p>", html, re.S | re.I)
    if m_anc:
        raw_parts = re.split(r"<br\s*/?>\s*<br\s*/?>", m_anc.group(1), flags=re.I)
        for rp in raw_parts:
            pt = _strip_tags(rp)
            if len(pt) >= 35:
                anchor_paras.append(pt)
    if not anchor_paras:
        m_anc2 = re.search(r"Anchor Investors</h[23]>(.*?)(?:<h[23]|</section>|</div>\s*</div>)", html, re.S | re.I)
        if m_anc2:
            for p in re.findall(r"<p[^>]*>(.*?)</p>", m_anc2.group(1), re.S | re.I):
                pt = _strip_tags(p)
                if len(pt) >= 35:
                    anchor_paras.append(pt)
    profile["anchor_investors"] = anchor_paras[:4]

    # 9. Peers Comparison table
    peers_html = _section_slice(html, "ipo-peers-comparison", 8000)
    peers: List[Dict[str, str]] = []
    if peers_html:
        rows = _parse_table_rows(peers_html)
        for row in rows[1:] if len(rows) > 1 else []:
            if len(row) >= 3 and row[0]:
                peers.append(
                    {
                        "name": row[0],
                        "pb": row[1] if len(row) > 1 else "—",
                        "pe": row[2] if len(row) > 2 else "—",
                        "ronw": row[3] if len(row) > 3 else "—",
                        "revenue": row[4] if len(row) > 4 else "—",
                    }
                )
    profile["peers"] = peers[:10]

    return profile


def fetch_ipoji_full_profile(ipo: Any) -> Optional[Dict[str, Any]]:
    """
    3-tier fast read-through cache:
      1. Redis / in-memory cache (~1ms)
      2. Persistent SQL Database (`ipo_profile_snapshots`, ~3ms — survives restarts/deploys!)
      3. Live fetch from ipoji.com -> saved permanently to DB + cached in Redis
    """
    cache_key = f"ipoji_full_profile_v2:{ipo.slug}"
    cached = cache.get(cache_key)
    if cached is not None:
        return None if cached == "__NONE__" else cached

    # Tier 2: Check persistent Database before hitting the external website
    try:
        from app.core.database import SessionLocal
        from app.models.ipo_models import IPOProfileSnapshot

        s_db = SessionLocal()
        try:
            snap = s_db.query(IPOProfileSnapshot).filter(IPOProfileSnapshot.slug == ipo.slug).first()
            if snap and snap.profile_json:
                loaded = json.loads(snap.profile_json)
                if isinstance(loaded, dict) and loaded:
                    cache.set(cache_key, loaded, ttl_seconds=21600)
                    return loaded
        finally:
            s_db.close()
    except Exception:
        pass

    from app.services.nse_ipo_sync import _ipoji_candidate_urls

    hdrs = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    }
    html = ""
    try:
        with httpx.Client(headers=hdrs, timeout=5.5, follow_redirects=True) as client:
            for url in _ipoji_candidate_urls(ipo):
                try:
                    r = client.get(url)
                    if r.status_code == 200 and r.text and len(r.text) > 5000:
                        html = r.text
                        break
                except Exception:
                    continue
    except Exception:
        return None

    if not html:
        cache.set(cache_key, "__NONE__", ttl_seconds=600)
        return None

    profile = parse_ipoji_full_profile(html)
    cache.set(cache_key, profile, ttl_seconds=21600)  # Redis / memory cache (6h)

    # Persist permanently to Database so subsequent deploys/restarts never re-fetch
    try:
        from app.core.database import SessionLocal
        from app.models.ipo_models import IPOProfileSnapshot

        s_db = SessionLocal()
        try:
            snap = s_db.query(IPOProfileSnapshot).filter(IPOProfileSnapshot.slug == ipo.slug).first()
            raw_json = json.dumps(profile, default=str)
            if snap:
                snap.profile_json = raw_json
            else:
                s_db.add(IPOProfileSnapshot(slug=ipo.slug, profile_json=raw_json))
            s_db.commit()
        except Exception:
            s_db.rollback()
        finally:
            s_db.close()
    except Exception:
        pass

    return profile

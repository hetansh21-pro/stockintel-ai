from __future__ import annotations

import email.utils
import hashlib
import re
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.cache import cache

IST = timezone(timedelta(hours=5, minutes=30))

GOOGLE_NEWS_RSS = "https://news.google.com/rss/search"
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

CATEGORY_LABELS_4: Dict[str, Dict[str, str]] = {
    "Quarterly Results": {
        "en": "Quarterly Results",
        "hi": "Timaahi Nateeje",
        "hindi": "तिमाही नतीजे",
        "gu": "ત્રિમાસિક પરિણામો",
    },
    "Dividend Announcements": {
        "en": "Dividend",
        "hi": "Dividend Ghoshaana",
        "hindi": "डिविडेंड घोषणा",
        "gu": "ડિવિડન્ડ જાહેરાત",
    },
    "New Contracts": {
        "en": "New Order / Deal",
        "hi": "Naya Order / Contract",
        "hindi": "नया ऑर्डर / समझौता",
        "gu": "નવો ઓર્ડર / કરાર",
    },
    "Mergers & Acquisitions": {
        "en": "Acquisition / Deal",
        "hi": "Acquisition / Deal",
        "hindi": "अधिग्रहण / सौदा",
        "gu": "અધિગ્રહણ / સોદો",
    },
    "Regulatory Updates": {
        "en": "Govt / Regulatory",
        "hi": "Sarkari / Regulatory",
        "hindi": "सरकारी / नियामक अपडेट",
        "gu": "સરકારી / નિયમનકારી અપડેટ",
    },
    "Company Announcements": {
        "en": "Company Update",
        "hi": "Company Update",
        "hindi": "कंपनी अपडेट",
        "gu": "કંપની અપડેટ",
    },
    "Industry News": {
        "en": "Market News",
        "hi": "Market & Sector News",
        "hindi": "बाज़ार समाचार",
        "gu": "બજાર સમાચાર",
    },
}

IMPACT_LABELS_4: Dict[str, Dict[str, str]] = {
    "Positive": {
        "en": "Positive Effect",
        "hi": "Achha Asar (Positive)",
        "hindi": "सकारात्मक असर",
        "gu": "સારી અસર",
    },
    "Negative": {
        "en": "Careful / Risk",
        "hi": "Savdhaani (Risk)",
        "hindi": "सावधानी / जोखिम",
        "gu": "સાવધાની / જોખમ",
    },
    "Neutral": {
        "en": "Normal Update",
        "hi": "Normal Update",
        "hindi": "सामान्य अपडेट",
        "gu": "સામાન્ય અપડેટ",
    },
}


def _clean_headline(raw_title: str, source: str = "") -> Tuple[str, str]:
    title = re.sub(r"\s+", " ", (raw_title or "")).strip()
    extracted_source = (source or "").strip()
    if " - " in title:
        left, right = title.rsplit(" - ", 1)
        if len(right) <= 48 and len(left) >= 18:
            title = left.strip()
            if not extracted_source:
                extracted_source = right.strip()
    return title, extracted_source or "Financial Press"


def _classify_category(title: str, has_symbol: bool = False) -> str:
    t = title.lower()
    if any(k in t for k in ("q1", "q2", "q3", "q4", "quarter", "net profit", "pat ", "ebitda", "results", "earnings", "revenue")):
        return "Quarterly Results"
    if any(k in t for k in ("dividend", "bonus issue", "stock split", "ex-date", "record date")):
        return "Dividend Announcements"
    if any(k in t for k in ("contract", "order win", "wins order", "secures order", "bags ", "awarded", "mou ", "project", "agreement", "partnership")):
        return "New Contracts"
    if any(k in t for k in ("acquire", "acquisition", "merger", "demerger", "stake", "buyout", "joint venture", "subsidiary")):
        return "Mergers & Acquisitions"
    if any(k in t for k in ("sebi", "rbi", "regulatory", "penalty", "court", "tribunal", "nclt", "tax notice", "clearance", "govt", "government", "ministry", "policy", "tariff")):
        return "Regulatory Updates"
    if any(k in t for k in ("board", "agm", "fundrais", "qip", "ipo", "ceo", "cfo", "md ", "appoint", "resign", "launch", "capex", "expansion", "plant")):
        return "Company Announcements"
    return "Company Announcements" if has_symbol else "Industry News"


def _classify_impact(title: str) -> str:
    t = title.lower()
    pos_hits = sum(
        1
        for k in (
            "surge", "rally", "rises", "jumps", "gains", "soars", "up ", "higher",
            "profit up", "beat", "growth", "wins", "bags", "secures", "approval",
            "dividend", "upgrade", "expansion", "record high", "outperform", "strong",
        )
        if k in t
    )
    neg_hits = sum(
        1
        for k in (
            "falls", "drops", "slips", "plunges", "slump", "tumbles", "down ",
            "lower", "loss", "penalty", "probe", "sebi notice", "downgrade",
            "cuts", "decline", "misses", "resign", "default", "warning", "halt",
            "pressure", "weak",
        )
        if k in t
    )
    if pos_hits > neg_hits:
        return "Positive"
    if neg_hits > pos_hits:
        return "Negative"
    return "Neutral"


def _is_low_quality_quote_page(title: str) -> bool:
    t = title.lower()
    junk_markers = (
        "bids offers",
        "forecast news and live quotes",
        "stock price & chart",
        "live bse/nse",
        "market action -",
        "stock market live chart",
        "buy/sell ",
        "(tsx:",
        "(nyse:",
        "(nasdaq:",
    )
    return any(m in t for m in junk_markers)


def _translate_headline_to_hinglish(headline: str) -> str:
    """
    Create a natural, accurate Hinglish headline using unambiguous multi-word phrase
    translations while preserving exact company names, numbers, and quote phrasing.
    """
    hi = headline.strip()
    replacements = [
        (r"\bquarterly results\b", "Timaahi Nateeje (Quarterly Results)"),
        (r"\bnet profit\b", "Net Profit (Shuddh Munafa)"),
        (r"\bshares jump\b", "share uchhle"),
        (r"\bshares surge\b", "share mein tezi aayi"),
        (r"\bshares rise\b", "share badhe"),
        (r"\bshares gain\b", "share badhe"),
        (r"\bshares fall\b", "share gire"),
        (r"\bshares drop\b", "share gire"),
        (r"\bshares slip\b", "share phisle"),
        (r"\bstock surges\b", "stock mein tezi aayi"),
        (r"\bstock jumps\b", "stock uchhla"),
        (r"\bstock falls\b", "stock gira"),
        (r"\bwins order\b", "ko mila naya order"),
        (r"\bbags order\b", "ko mila naya order"),
        (r"\bsecures order\b", "ko mila naya order"),
        (r"\bshould you buy\b", "kya kharidna chahiye"),
    ]
    for pattern, repl in replacements:
        hi = re.sub(pattern, repl, hi, flags=re.IGNORECASE)
    return hi


def _build_why_it_matters(category: str, impact: str, symbol: str) -> Dict[str, str]:
    target = symbol or "listed Indian equities"
    target_hi = symbol or "Indian stocks"

    if category == "Quarterly Results":
        if impact == "Positive":
            return {
                "en": f"Strong quarterly results improve confidence in {target}'s profit growth and can support share value if cash flow matches.",
                "hi": f"{target_hi} ke mazboot quarterly nateeje kamai badhne ka bharosa dete hain — share ko positive support mil sakta hai.",
                "hindi": f"{target_hi} के मजबूत तिमाही नतीजे कमाई और मुनाफ़े में बढ़ोतरी का भरोसा देते हैं, जिससे शेयर को सहारा मिलता है।",
                "gu": f"{target_hi} ના મજબૂત ત્રિમાસિક પરિણામો નફો વધવાનો વિશ્વાસ આપે છે, જેનાથી શેરને સારો ટેકો મળી શકે.",
            }
        if impact == "Negative":
            return {
                "en": f"Weak quarterly numbers for {target} can put short-term pressure on the share price until margins recover.",
                "hi": f"{target_hi} ke kamzor nateejo se short term mein share par dabav aa sakta hai jab tak margins na sudhre.",
                "hindi": f"{target_hi} के कमजोर नतीजों से कम समय में शेयर पर दबाव रह सकता है जब तक मार्जिन में सुधार न हो।",
                "gu": f"{target_hi} ના નબળા પરિણામોથી ટૂંકા ગાળામાં શેર પર દબાણ આવી શકે જ્યાં સુધી માર્જિન સુધરે નહીં.",
            }
        return {
            "en": f"Quarterly financial update for {target}; shows whether sales and profits are improving or slowing.",
            "hi": f"{target_hi} ke timaahi nateeje batate hain ki bikri aur munafa badh raha hai ya ruk gaya hai.",
            "hindi": f"{target_hi} के तिमाही नतीजे दिखाते हैं कि कंपनी की बिक्री और मुनाफ़ा बढ़ रहा है या धीमा पड़ा है।",
            "gu": f"{target_hi} ના ત્રિમાસિક પરિણામો દર્શાવે છે કે વેચાણ અને નફો વધી રહ્યો છે કે ધીમો પડ્યો છે.",
        }

    if category == "New Contracts":
        return {
            "en": f"New orders bring future sales visibility for {target}, though real profit depends on timely delivery and margins.",
            "hi": f"Naye order se {target_hi} ki aane wali kamai badhti hai, par asli faayda sahi margin par kaam poora hone se milega.",
            "hindi": f"नए ऑर्डर से {target_hi} की भविष्य की बिक्री पक्की होती है, पर असली लाभ समय पर काम और मार्जिन पर निर्भर है।",
            "gu": f"નવા ઓર્ડરથી {target_hi} ની આગામી કમાણી વધે છે, પરંતુ અસલી ફાયદો સમયસર કામ અને માર્જિન પર આધારિત છે.",
        }

    if category == "Dividend Announcements":
        return {
            "en": f"Dividend payout shows {target} has real cash to share with investors.",
            "hi": f"Dividend dene ka matlab {target_hi} ke paas investors ke saath baantne ke liye asli cash maujood hai.",
            "hindi": f"डिविडेंड का मतलब है कि {target_hi} के पास निवेशकों के साथ बांटने के लिए वास्तविक नकदी मौजूद है।",
            "gu": f"ડિવિડન્ડ દર્શાવે છે કે {target_hi} પાસે રોકાણકારોને આપવા માટે અસલી રોકડ ઉપલબ્ધ છે.",
        }

    if category == "Mergers & Acquisitions":
        return {
            "en": f"Deals or acquisitions can expand {target}'s business, or increase debt depending on how the deal is funded.",
            "hi": f"Deal ya acquisition se {target_hi} ka business badh sakta hai, par dekhna hoga ki karz (debt) toh nahi badha.",
            "hindi": f"सौदे या अधिग्रहण से {target_hi} का व्यवसाय बढ़ सकता है, पर देखना होगा कि कर्ज तो नहीं बढ़ा।",
            "gu": f"ડીલ કે અધિગ્રહણથી {target_hi} નો ધંધો વધી શકે, પણ જોવું રહ્યું કે કંપનીનું દેવું વધ્યું નથી ને.",
        }

    if category == "Regulatory Updates":
        return {
            "en": f"Government or regulatory changes can directly impact {target}'s costs, taxes, or business permissions.",
            "hi": f"Sarkari ya regulatory niyam badalne se {target_hi} ke kharch, tax ya kaam par seedha asar pad sakta hai.",
            "hindi": f"सरकारी या नियामक बदलाव से {target_hi} के खर्च, टैक्स या कामकाज पर सीधा असर पड़ सकता है।",
            "gu": f"સરકારી કે નિયમનકારી ફેરફારથી {target_hi} ના ખર્ચ, ટેક્સ કે કામકાજ પર સીધી અસર પડી શકે.",
        }

    if impact == "Positive":
        return {
            "en": f"Positive update for {target}; supports market confidence alongside strong fundamentals.",
            "hi": f"{target_hi} ke liye yeh achhi khabar hai jo investor confidence badhati hai.",
            "hindi": f"{target_hi} के लिए यह सकारात्मक खबर है जो निवेशकों का भरोसा बढ़ाती है।",
            "gu": f"{target_hi} માટે આ સારા સમાચાર છે જે રોકાણકારોનો વિશ્વાસ વધારે છે.",
        }
    if impact == "Negative":
        return {
            "en": f"Cautionary news for {target}; can bring short-term volatility or risk monitoring.",
            "hi": f"{target_hi} ke liye savdhaani wali khabar hai; short term mein share mein utaar-chadhav aa sakta hai.",
            "hindi": f"{target_hi} के लिए सतर्क रहने वाली खबर है; कम समय में उतार-चढ़ाव आ सकता है।",
            "gu": f"{target_hi} માટે સાવધાની રાખવાના સમાચાર છે; ટૂંકા ગાળામાં વધઘટ થઈ શકે.",
        }
    return {
        "en": f"Market update for {target}; useful context to track alongside company profits and valuation.",
        "hi": f"{target_hi} se judi normal update; ise company ke profit aur valuation ke saath mila kar dekhein.",
        "hindi": f"{target_hi} से जुड़ा सामान्य अपडेट; इसे कंपनी के मुनाफ़े और मूल्यांकन के साथ मिलाकर देखें।",
        "gu": f"{target_hi} ને લગતું સામાન્ય અપડેટ; તેને કંપનીના નફા અને ભાવ સાથે સરખાવીને જુઓ.",
    }


def _build_what_to_do(category: str, impact: str, symbol: str) -> Dict[str, str]:
    if impact == "Negative":
        return {
            "en": "Do not panic-sell solely on headlines. Check Debt, Red Flags, and next quarterly earnings impact first.",
            "hi": "Sirf ek khabar dekh kar ghabrahat mein bechein nahi — pehle Debt, Red Flags aur agle quarterly profit par asar check karein.",
            "hindi": "सिर्फ़ खबर देखकर घबराहट में बेचें नहीं — पहले कर्ज, रेड फ्लैग्स और अगले तिमाही मुनाफ़े पर असर जांचें।",
            "gu": "માત્ર સમાચાર જોઈને ગભરાટમાં વેચાણ ન કરો — પહેલાં દેવું, ચેતવણી અને આગામી પરિણામોની અસર તપાસો.",
        }
    if impact == "Positive":
        return {
            "en": "Positive signal, but avoid chasing price spikes blindly — verify Fair Value (DCF) and ROE before buying.",
            "hi": "Achhi khabar hai, par tezi mein bina soche na kharidein — pehle Fair Value (DCF) aur Quality Score check karein.",
            "hindi": "सकारात्मक संकेत है, पर तेज़ी में पीछा न करें — खरीदने से पहले उचित मूल्य (DCF) और स्कोर जांचें।",
            "gu": "સકારાત્મક સંકેત છે, પરંતુ તેજીમાં ઉતાવળ ન કરો — ખરીદતા પહેલા વાજબી કિંમત (DCF) અને સ્કોર તપાસો.",
        }
    return {
        "en": "Keep on your watchlist; real investment decisions should rely on yearly profits, cash flows, and valuation.",
        "hi": "Ise bas jaankari ke liye padhein — invest karne ka faisla hamesha saalana profit, cash flow aur sahi price dekh kar lein.",
        "hindi": "इसे केवल जानकारी के लिए समझें — निवेश का निर्णय हमेशा मुनाफ़े, कैश फ्लो और उचित मूल्य देखकर लें।",
        "gu": "આ માત્ર માહિતી માટે છે — રોકાણનો નિર્ણય હંમેશા નફો, કેશ ફ્લો અને યોગ્ય ભાવ જોઈને જ લેવો.",
    }


def enrich_news_item_bilingual(item: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure every news item carries simple 4-language summaries, effects, and actions."""
    out = dict(item)
    symbol = (out.get("symbol") or "MARKET").upper()
    source = out.get("source") or "Financial Press"
    date_str = out.get("published_at") or out.get("date") or ""
    headline = out.get("headline") or ""
    category = out.get("category") or _classify_category(headline, has_symbol=symbol != "MARKET")
    hi_headline = _translate_headline_to_hinglish(headline)
    cat_obj = CATEGORY_LABELS_4.get(category, {"en": category, "hi": category, "hindi": category, "gu": category})

    if "headline_bi" not in out:
        out["headline_bi"] = {
            "en": headline,
            "hi": hi_headline,
            "hindi": headline,
            "gu": headline,
        }
    else:
        out["headline_bi"] = {
            "en": out["headline_bi"].get("en") or headline,
            "hi": out["headline_bi"].get("hi") or hi_headline,
            "hindi": out["headline_bi"].get("hindi") or headline,
            "gu": out["headline_bi"].get("gu") or headline,
        }

    out["category_bi"] = cat_obj

    impact = ((out.get("ai_interpretation") or {}).get("impact")) or _classify_impact(headline)
    out["impact_bi"] = IMPACT_LABELS_4.get(impact, IMPACT_LABELS_4["Neutral"])

    facts_en = out.get("verified_facts") or f"Reported by {source} ({date_str}): {headline}."
    out["verified_facts_bi"] = {
        "en": facts_en,
        "hi": f"{source} ({date_str}) ke mutabik: {hi_headline}.",
        "hindi": f"{source} ({date_str}) की रिपोर्ट: {headline}।",
        "gu": f"{source} ({date_str}) ના અહેવાલ મુજબ: {headline}.",
    }
    out["simple_summary"] = {
        "en": f"In short ({cat_obj['en']}): {headline} (via {source}).",
        "hi": f"Sidhi bhasha mein ({cat_obj['hi']}): {hi_headline} (Source: {source}).",
        "hindi": f"सरल शब्दों में ({cat_obj['hindi']}): {headline} (स्रोत: {source})।",
        "gu": f"સરળ શબ્દોમાં ({cat_obj['gu']}): {headline} (સ્રોત: {source}).",
    }

    why_4 = _build_why_it_matters(category, impact, symbol if symbol != "MARKET" else "Indian stocks")
    if "ai_interpretation" not in out or not isinstance(out["ai_interpretation"], dict):
        out["ai_interpretation"] = {"impact": impact, "why_it_matters": why_4}
    else:
        existing_why = out["ai_interpretation"].get("why_it_matters") or {}
        out["ai_interpretation"] = {
            "impact": impact,
            "why_it_matters": {
                "en": existing_why.get("en") or why_4["en"],
                "hi": existing_why.get("hi") or why_4["hi"],
                "hindi": existing_why.get("hindi") or why_4["hindi"],
                "gu": existing_why.get("gu") or why_4["gu"],
            },
        }
    out["what_to_do"] = _build_what_to_do(category, impact, symbol)
    return out


def _guess_symbol_from_title(title: str) -> Tuple[str, str]:
    t = title.upper()
    symbol_map = [
        ("RELIANCE", "RELIANCE", "Reliance Industries"),
        ("TCS", "TCS", "Tata Consultancy Services"),
        ("HDFC BANK", "HDFCBANK", "HDFC Bank"),
        ("HDFCBANK", "HDFCBANK", "HDFC Bank"),
        ("INFOSYS", "INFY", "Infosys"),
        ("INFY", "INFY", "Infosys"),
        ("ICICI BANK", "ICICIBANK", "ICICI Bank"),
        ("ICICIBANK", "ICICIBANK", "ICICI Bank"),
        ("SBI", "SBIN", "State Bank of India"),
        ("STATE BANK", "SBIN", "State Bank of India"),
        ("BHARTI AIRTEL", "BHARTIARTL", "Bharti Airtel"),
        ("AIRTEL", "BHARTIARTL", "Bharti Airtel"),
        ("ITC", "ITC", "ITC"),
        ("L&T", "LT", "Larsen & Toubro"),
        ("LARSEN", "LT", "Larsen & Toubro"),
        ("VEDANTA", "VEDL", "Vedanta"),
        ("VEDL", "VEDL", "Vedanta"),
        ("TATA MOTORS", "TATAMOTORS", "Tata Motors"),
        ("TATA STEEL", "TATASTEEL", "Tata Steel"),
        ("WIPRO", "WIPRO", "Wipro"),
        ("HCL TECH", "HCLTECH", "HCL Technologies"),
        ("SUN PHARMA", "SUNPHARMA", "Sun Pharma"),
        ("MARUTI", "MARUTI", "Maruti Suzuki"),
        ("BAJAJ FINANCE", "BAJFINANCE", "Bajaj Finance"),
        ("ADANI", "ADANIENT", "Adani Group"),
        ("NIFTY", "NIFTY50", "Indian Market"),
        ("SENSEX", "SENSEX", "Indian Market"),
    ]
    for needle, sym, cname in symbol_map:
        if needle in t:
            return sym, cname
    return "MARKET", "Indian Equities"


def _parse_pub_datetime(pub_raw: str) -> Tuple[datetime, str, str]:
    try:
        dt = email.utils.parsedate_to_datetime(pub_raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_ist = dt.astimezone(IST)
        return dt_ist, dt_ist.strftime("%Y-%m-%d"), dt_ist.strftime("%Y-%m-%d %H:%M IST")
    except Exception:
        now = datetime.now(IST)
        return now, now.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d %H:%M IST")


def _fetch_google_news_rss(query: str, max_items: int = 12) -> List[Dict[str, Any]]:
    url = f"{GOOGLE_NEWS_RSS}?q={urllib.parse.quote(query)}&hl=en-IN&gl=IN&ceid=IN:en"
    try:
        resp = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=6.5, follow_redirects=True)
        if resp.status_code != 200:
            return []
        root = ET.fromstring(resp.text)
    except Exception:
        return []

    rows: List[Dict[str, Any]] = []
    for item in root.findall("./channel/item")[: max_items * 2]:
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        src_el = item.find("source")
        src_name = src_el.text.strip() if src_el is not None and src_el.text else ""
        headline, clean_source = _clean_headline(raw_title, src_name)
        if not headline or not link or _is_low_quality_quote_page(headline):
            continue
        dt_ist, date_iso, published_at = _parse_pub_datetime(pub_raw)
        rows.append(
            {
                "headline": headline,
                "url": link,
                "source": clean_source,
                "date": date_iso,
                "published_at": published_at,
                "_sort_ts": dt_ist.timestamp(),
            }
        )
        if len(rows) >= max_items:
            break
    return rows


def _fetch_yfinance_news(symbol: str, max_items: int = 8) -> List[Dict[str, Any]]:
    try:
        import yfinance as yf
    except Exception:
        return []

    rows: List[Dict[str, Any]] = []
    clean_sym = symbol.upper().replace(".NS", "").replace(".BO", "")
    for suffix in (".NS", ".BO"):
        try:
            raw_news = yf.Ticker(f"{clean_sym}{suffix}").news or []
        except Exception:
            raw_news = []
        if not raw_news:
            continue
        for entry in raw_news[:max_items]:
            content = entry.get("content") if isinstance(entry.get("content"), dict) else {}
            title = (content.get("title") or entry.get("title") or "").strip()
            provider = (
                (content.get("provider") or {}).get("displayName")
                if isinstance(content.get("provider"), dict)
                else None
            ) or entry.get("publisher") or "Yahoo Finance"
            link = (
                (content.get("canonicalUrl") or {}).get("url")
                if isinstance(content.get("canonicalUrl"), dict)
                else None
            ) or (
                (content.get("clickThroughUrl") or {}).get("url")
                if isinstance(content.get("clickThroughUrl"), dict)
                else None
            ) or entry.get("link") or ""

            pub_raw = content.get("pubDate") or entry.get("providerPublishTime")
            if isinstance(pub_raw, (int, float)):
                dt_ist = datetime.fromtimestamp(pub_raw, tz=IST)
            elif isinstance(pub_raw, str) and pub_raw:
                try:
                    dt_ist = datetime.fromisoformat(pub_raw.replace("Z", "+00:00")).astimezone(IST)
                except Exception:
                    dt_ist = datetime.now(IST)
            else:
                dt_ist = datetime.now(IST)

            if not title or not link:
                continue
            rows.append(
                {
                    "headline": title,
                    "url": link,
                    "source": str(provider),
                    "date": dt_ist.strftime("%Y-%m-%d"),
                    "published_at": dt_ist.strftime("%Y-%m-%d %H:%M IST"),
                    "_sort_ts": dt_ist.timestamp(),
                }
            )
        if rows:
            break
    return rows


def fetch_live_news(
    symbol: str = "",
    company_name: str = "",
    limit: int = 24,
    force_refresh: bool = False,
) -> List[Dict[str, Any]]:
    """
    Fetch real, up-to-date daily Indian stock news from Google News India RSS
    (and Yahoo Finance when a specific NSE/BSE symbol is requested).
    Cached for 15 minutes so news updates automatically every day without hammering feeds.
    """
    sym_upper = symbol.strip().upper()
    cache_key = f"live_news:{sym_upper or 'MARKET'}:{limit}"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    raw_rows: List[Dict[str, Any]] = []
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=4) as pool:
        if sym_upper:
            search_term = company_name.strip() or sym_upper
            if sym_upper not in search_term.upper():
                query = f'("{search_term}" OR {sym_upper}) (results OR profit OR dividend OR order OR stock) India when:14d'
            else:
                query = f'"{search_term}" (results OR profit OR dividend OR order OR stock) India when:14d'
            fut_rss = pool.submit(_fetch_google_news_rss, query, limit)
            fut_yf = pool.submit(_fetch_yfinance_news, sym_upper, 8)
            try:
                raw_rows.extend(fut_rss.result(timeout=4.0))
            except Exception:
                pass
            if len(raw_rows) < 4:
                try:
                    fallback_q = f'"{search_term}" India business news when:45d'
                    raw_rows.extend(_fetch_google_news_rss(fallback_q, max_items=limit))
                except Exception:
                    pass
            try:
                raw_rows.extend(fut_yf.result(timeout=3.5))
            except Exception:
                pass
        else:
            queries = [
                "Sensex Nifty Indian stock market news today when:3d",
                "Indian companies NSE BSE quarterly profit dividend order win acquisition India when:5d",
            ]
            futs = [pool.submit(_fetch_google_news_rss, q, max(10, limit // 2 + 4)) for q in queries]
            for f in futs:
                try:
                    raw_rows.extend(f.result(timeout=4.5))
                except Exception:
                    pass

    seen_keys = set()
    normalized: List[Dict[str, Any]] = []
    raw_rows.sort(key=lambda r: r.get("_sort_ts", 0), reverse=True)

    for r in raw_rows:
        headline = r["headline"]
        dedupe_key = re.sub(r"[^a-z0-9]", "", headline.lower())[:56]
        if not dedupe_key or dedupe_key in seen_keys:
            continue
        seen_keys.add(dedupe_key)

        if sym_upper:
            item_sym = sym_upper
            item_cname = company_name or sym_upper
        else:
            item_sym, item_cname = _guess_symbol_from_title(headline)

        category = _classify_category(headline, has_symbol=bool(sym_upper))
        impact = _classify_impact(headline)
        digest = hashlib.md5(f"{item_sym}:{headline}:{r['date']}".encode("utf-8")).hexdigest()[:10]
        base_item = {
            "id": f"live-{item_sym.lower()}-{digest}",
            "symbol": item_sym,
            "company_name": item_cname,
            "category": category,
            "headline": headline,
            "source": r["source"],
            "date": r["date"],
            "published_at": r["published_at"],
            "url": r["url"],
            "verified_facts": f"Reported by {r['source']} ({r['published_at']}): {headline}.",
            "ai_interpretation": {
                "impact": impact,
                "why_it_matters": _build_why_it_matters(category, impact, item_sym if item_sym != "MARKET" else "Indian equities"),
            },
            "is_live_news": True,
            "_sort_ts": r.get("_sort_ts", 0),
        }
        normalized.append(enrich_news_item_bilingual(base_item))
        if len(normalized) >= limit:
            break

    cache.set(cache_key, normalized, ttl_seconds=900)
    return normalized

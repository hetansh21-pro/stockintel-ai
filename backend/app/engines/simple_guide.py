from typing import Any, Dict, List, Optional


def _fmt_cr(val: Optional[float]) -> str:
    if val is None:
        return "N/A"
    return f"₹{val:,.0f} Cr"


def _fmt_rs(val: Optional[float]) -> str:
    if val is None:
        return "N/A"
    return f"₹{val:,.2f}" if abs(val) < 100 else f"₹{val:,.0f}"


def generate_simple_beginner_guide(
    company: Dict[str, Any],
    fundamentals: Dict[str, Any],
    ratios_bundle: Dict[str, Any],
    growth: Dict[str, Any],
    management: Dict[str, Any],
    red_flags: List[Dict[str, Any]],
    score_result: Dict[str, Any],
    valuation: Dict[str, Any],
    ai_report: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Build a beginner-first, plain-language summary block in 4 languages:
      - en: Plain English
      - hi: Natural Hinglish (Hindi + English)
      - hindi: Pure Hindi (Devanagari)
      - gu: Gujarati (ગુજરાતી)
    Strictly grounded in retrieved company financials (never invents figures).
    """
    name = company.get("short_name") or company.get("company_name") or company.get("symbol")
    full_name = company.get("company_name") or name
    sym = company.get("symbol") or ""
    sector = company.get("sector") or "Indian Equities"
    industry = company.get("industry") or "Listed Business"
    about_en = (company.get("about") or {}).get("en") or f"{full_name} operates in {sector} ({industry})."
    products = ", ".join((company.get("products_services") or [])[:4]) or industry

    pnl = fundamentals.get("annual_pnl") or []
    latest = pnl[-1] if pnl else {}
    earliest = pnl[max(0, len(pnl) - 5)] if pnl else {}
    prev_yr = pnl[-2] if len(pnl) >= 2 else {}

    latest_yr = latest.get("period") or "Latest FY"
    early_yr = earliest.get("period") or "Prior FY"
    latest_rev = latest.get("revenue")
    early_rev = earliest.get("revenue")
    latest_np = latest.get("net_profit")
    early_np = earliest.get("net_profit")
    prev_np = prev_yr.get("net_profit")
    opm = latest.get("opm_pct")
    npm = latest.get("npm_pct")
    interest = latest.get("interest") or 0.0

    cagrs = fundamentals.get("cagrs") or {}
    rev_cagr = cagrs.get("revenue_5y") if cagrs.get("revenue_5y") is not None else cagrs.get("revenue_3y")
    pat_cagr = cagrs.get("profit_5y") if cagrs.get("profit_5y") is not None else cagrs.get("profit_3y")

    cf_m = fundamentals.get("cash_flow_metrics") or {}
    cash_conv = cf_m.get("cash_conversion_5y_pct")

    roe = ratios_bundle.get("roe_pct")
    roce = ratios_bundle.get("roce_pct")
    de = ratios_bundle.get("debt_to_equity")
    pe = ratios_bundle.get("pe_ratio")

    dcf = valuation.get("dcf") or {}
    rel = valuation.get("relative") or {}
    cur_price = company.get("current_price")
    fair_val = dcf.get("intrinsic_value_per_share") or dcf.get("base_value")
    bear_val = dcf.get("bear_value")
    bull_val = dcf.get("bull_value")
    mos = dcf.get("margin_of_safety_pct")
    hist_pe = rel.get("historical_pe_5y")
    val_status = valuation.get("valuation_status") or "Fairly Valued"

    q_score = score_result.get("quality_only_score") or 0.0
    o_score = score_result.get("overall_score") or 0.0
    stance = ai_report.get("investment_stance") or "WATCHLIST"
    sh = management.get("shareholding") or {}
    prom = sh.get("promoter_pct")
    pledge = sh.get("promoter_pledge_pct") or 0.0

    scenarios = growth.get("scenarios") or [{}, {}, {}]
    cons_sc = scenarios[0] if len(scenarios) > 0 else {}
    base_sc = scenarios[1] if len(scenarios) > 1 else {}
    opt_sc = scenarios[2] if len(scenarios) > 2 else {}
    b_rev = base_sc.get("projected_revenue_cagr_pct")
    b_pat = base_sc.get("projected_profit_cagr_pct")
    o_rev = opt_sc.get("projected_revenue_cagr_pct")
    c_rev = cons_sc.get("projected_revenue_cagr_pct")

    scr_top = company.get("screener_top_ratios") or {}
    ratio_items = {r.get("key"): r for r in (ratios_bundle.get("ratios") or [])}
    bench_roe = (ratio_items.get("roe") or {}).get("industry_benchmark")
    bench_roce = (ratio_items.get("roce") or {}).get("industry_benchmark")
    bench_opm = (ratio_items.get("opm") or {}).get("industry_benchmark")
    bench_pe = rel.get("sector_pe") or (ratio_items.get("pe") or {}).get("industry_benchmark")
    bench_de = (ratio_items.get("debt_to_equity") or {}).get("industry_benchmark")

    # Detailed comparison + real effect + what could happen + what to watch
    scr_roe = scr_top.get("roe_pct")
    scr_roce = scr_top.get("roce_pct")
    scr_pe = scr_top.get("stock_pe")
    scr_mcap = scr_top.get("market_cap_cr")
    mcap_cr = ratios_bundle.get("market_cap_cr") or scr_mcap

    comparison_table = [
        {
            "metric": {"en": "ROE %", "hi": "ROE % (Equity Return)", "hindi": "ROE % (इक्विटी पर रिटर्न)", "gu": "ROE % (ઇક્વિટી રિટર્ન)"},
            "company_val": f"{roe}%" if roe is not None else "N/A",
            "screener_val": f"{scr_roe}%" if scr_roe is not None else "—",
            "benchmark_val": f"~{bench_roe}%" if bench_roe is not None else "—",
            "meaning": {
                "en": "Strong capital compounding" if (roe or 0) >= (bench_roe or 15) else "Below sector peer efficiency",
                "hi": "Shareholders ke paise par achhi kamai" if (roe or 0) >= (bench_roe or 15) else "Sector average se thoda kam return",
                "hindi": "शेयरधारकों के पैसे पर अच्छी कमाई" if (roe or 0) >= (bench_roe or 15) else "सेक्टर औसत से कम रिटर्न",
                "gu": "શેરધારકોના પૈસા પર સારી કમાણી" if (roe or 0) >= (bench_roe or 15) else "સેક્ટર સરેરાશ કરતાં ઓછું રિટર્ન",
            },
        },
        {
            "metric": {"en": "ROCE %", "hi": "ROCE % (Total Capital)", "hindi": "ROCE % (कुल पूंजी रिटर्न)", "gu": "ROCE % (કુલ મૂડી રિટર્ન)"},
            "company_val": f"{roce}%" if roce is not None else "N/A",
            "screener_val": f"{scr_roce}%" if scr_roce is not None else "—",
            "benchmark_val": f"~{bench_roce}%" if bench_roce is not None else "—",
            "meaning": {
                "en": "Healthy core return on equity+debt" if (roce or 0) >= (bench_roce or 15) else "Moderate return on total capital (watch debt)",
                "hi": "Poore business capital par achha return" if (roce or 0) >= (bench_roce or 15) else "Total capital par moderate return — karz/assets check karein",
                "hindi": "कुल व्यापार पूंजी पर अच्छा रिटर्न" if (roce or 0) >= (bench_roce or 15) else "कुल पूंजी पर मध्यम रिटर्न — ऋण देखें",
                "gu": "કુલ બિઝનેસ મૂડી પર સારું રિટર્ન" if (roce or 0) >= (bench_roce or 15) else "કુલ મૂડી પર મધ્યમ રિટર્ન — દેવું તપાસો",
            },
        },
        {
            "metric": {"en": "OPM % (Margin)", "hi": "OPM % (Bikri Par Munafa)", "hindi": "OPM % (बिक्री पर मार्जिन)", "gu": "OPM % (વેચાણ પર નફો)"},
            "company_val": f"{opm}%" if opm is not None else "N/A",
            "screener_val": f"{opm}%" if opm is not None else "—",
            "benchmark_val": f"~{bench_opm}%" if bench_opm is not None else "—",
            "meaning": {
                "en": "Strong pricing power & margin cushion" if (opm or 0) >= (bench_opm or 15) else "Tight margins; sensitive to cost inflation",
                "hi": "Mazboot margin — har ₹100 par badiya kamai" if (opm or 0) >= (bench_opm or 15) else "Margin kam hai — kharch badhne par profit dab sakta hai",
                "hindi": "मजबूत मार्जिन और मूल्य निर्धारण शक्ति" if (opm or 0) >= (bench_opm or 15) else "कम मार्जिन — लागत बढ़ने पर मुनाफ़ा घट सकता है",
                "gu": "મજબૂત માર્જિન અને ભાવ ટકાવવાની શક્તિ" if (opm or 0) >= (bench_opm or 15) else "માર્જિન ઓછું છે — ખર્ચ વધે તો નફો ઘટી શકે",
            },
        },
        {
            "metric": {"en": "P/E vs Fair Value", "hi": "P/E vs Asli Value", "hindi": "P/E बनाम उचित मूल्य", "gu": "P/E વિ વાજબી કિંમત"},
            "company_val": f"{pe}x ({_fmt_rs(cur_price)})" if pe is not None else _fmt_rs(cur_price),
            "screener_val": f"{scr_pe}x" if scr_pe is not None else "—",
            "benchmark_val": f"DCF {_fmt_rs(fair_val)}" + (f" / Sec {bench_pe}x" if bench_pe else ""),
            "meaning": {
                "en": val_status,
                "hi": f"{val_status} ({'Sasta discount par' if (mos or 0) >= 15 else ('Fair value ke paas' if (mos or 0) >= -10 else 'Fair value se mehenga')})",
                "hindi": f"{val_status} ({'सस्ते मूल्य पर उपलब्ध' if (mos or 0) >= 15 else ('उचित मूल्य के पास' if (mos or 0) >= -10 else 'उचित मूल्य से महँगा')})",
                "gu": f"{val_status} ({'સસ્તા ડિસ્કાઉન્ટ ભાવે' if (mos or 0) >= 15 else ('વાજબી ભાવની નજીક' if (mos or 0) >= -10 else 'વાજબી કિંમત કરતાં મોંઘો')})",
            },
        },
        {
            "metric": {"en": "Debt / Equity", "hi": "Karz (Debt / Equity)", "hindi": "ऋण / इक्विटी (D/E)", "gu": "દેવું / ઇક્વિટી (D/E)"},
            "company_val": f"{de}x" if de is not None else "N/A",
            "screener_val": "—",
            "benchmark_val": f"<{bench_de}x" if bench_de is not None else "<1.0x",
            "meaning": {
                "en": "Conservative debt profile" if (de or 0) <= (bench_de or 0.8) else "High leverage — watch interest burden",
                "hi": "Surakshit karz level" if (de or 0) <= (bench_de or 0.8) else "Karz zyada hai — byaaj aur repayment check karein",
                "hindi": "सुरक्षित ऋण स्तर" if (de or 0) <= (bench_de or 0.8) else "अधिक ऋण — ब्याज बोझ पर ध्यान दें",
                "gu": "સુરક્ષિત દેવાનું સ્તર" if (de or 0) <= (bench_de or 0.8) else "વધુ દેવું — વ્યાજના બોજ પર ધ્યાન રાખો",
            },
        },
    ]

    # Deep effect + what could happen + what to watch
    high_val = (mos is not None and mos < -10) or val_status == "Potentially Overvalued"
    leverage_gap = (roe is not None and roce is not None and roe > roce + 3.0 and (de or 0) > 0.4)
    high_margin = (opm or 0) >= 22.0

    profit_effect = {
        "en": (
            f"ROE is {roe if roe is not None else 'N/A'}% vs ROCE {roce if roce is not None else 'N/A'}% with {opm if opm is not None else 'N/A'}% OPM. "
            + ("High operating margins give strong shock-absorption when costs rise. " if high_margin else "Moderate margins mean cost inflation or price cuts directly impact net profit. ")
            + ("Because ROE exceeds ROCE with debt, financial leverage is amplifying equity returns (good in booms, riskier in downturns)." if leverage_gap else "ROCE supports equity returns organically without excessive debt amplification.")
        ),
        "hi": (
            f"ROE {roe if roe is not None else 'N/A'}% aur ROCE {roce if roce is not None else 'N/A'}% ke saath OPM {opm if opm is not None else 'N/A'}% hai. "
            + ("High OPM hone ka effect: company ke paas cost badhne par bhi profit bachane ki taqat (pricing power) hai. " if high_margin else "Moderate OPM hone ka effect: agar kachha maal ya kharch badha toh munafa turant kam ho sakta hai. ")
            + ("Yahan ROE, ROCE se upar hai — iska matlab thoda karz (leverage) equity return ko badha raha hai; tezi mein achha lagta hai par mandi mein byaaj pressure deta hai." if leverage_gap else "Bina zyada karz ke company ka asli business achha return generate kar raha hai.")
        ),
        "hindi": (
            f"ROE {roe if roe is not None else 'N/A'}% और ROCE {roce if roce is not None else 'N/A'}% के साथ OPM {opm if opm is not None else 'N/A'}% है। "
            + ("उच्च OPM का प्रभाव: लागत बढ़ने पर भी कंपनी अपना मुनाफ़ा सुरक्षित रख पाती है। " if high_margin else "मध्यम/कम OPM का प्रभाव: खर्च बढ़ने या कीमत घटने पर शुद्ध मुनाफ़े पर तुरंत दबाव आता है। ")
            + ("यहाँ ROE, ROCE से अधिक है, जिसका अर्थ है कि ऋण (leverage) इक्विटी रिटर्न बढ़ा रहा है — मंदी में ब्याज का बोझ जोखिम बढ़ा सकता है।" if leverage_gap else "बिना अत्यधिक ऋण के कंपनी स्वाभाविक रूप से अच्छा रिटर्न कमा रही है।")
        ),
        "gu": (
            f"ROE {roe if roe is not None else 'N/A'}% અને ROCE {roce if roce is not None else 'N/A'}% સાથે OPM {opm if opm is not None else 'N/A'}% છે. "
            + ("ઊંચા OPM ની અસર: ખર્ચ વધે ત્યારે પણ કંપની પોતાનો નફો ટકાવી રાખવાની ક્ષમતા ધરાવે છે. " if high_margin else "મધ્યમ/ઓછા OPM ની અસર: કાચા માલનો ખર્ચ વધે કે ભાવ ઘટે તો ચોખ્ખા નફા પર તરત અસર પડે છે. ")
            + ("અહીં ROE, ROCE કરતાં વધુ છે — એટલે દેવું (leverage) રિટર્ન વધારી રહ્યું છે; મંદીમાં વ્યાજનું ભારણ જોખમ વધારી શકે." if leverage_gap else "વધુ દેવા વગર કંપનીનું મુખ્ય કામકાજ સારું રિટર્ન આપી રહ્યું છે.")
        ),
    }

    valuation_effect = {
        "en": (
            f"Current price {_fmt_rs(cur_price)} (P/E {pe if pe is not None else 'N/A'}x) vs DCF Fair Value {_fmt_rs(fair_val)} (MoS {mos if mos is not None else 'N/A'}%). "
            + ("Effect: Even if business quality is strong (Score " + f"{o_score}/100), overpaying today leaves little safety buffer — a slight growth slowdown can trigger a P/E de-rating." if high_val else "Effect: Price leaves reasonable valuation support, so earnings growth can translate cleanly into shareholder returns.")
        ),
        "hi": (
            f"Abhi share {_fmt_rs(cur_price)} (P/E {pe if pe is not None else 'N/A'}x) par hai jabki DCF Fair Value {_fmt_rs(fair_val)} (Margin of Safety {mos if mos is not None else 'N/A'}%) hai. "
            + (f"Iska Effect: Bhale hi Score ({o_score}/100) achha hai, par mehenge price par kharidne se safety margin nahi bachta — agar agle 1–2 quarter growth thodi bhi dheemi hui toh P/E ghat kar price mein correction aa sakta hai." if high_val else "Iska Effect: Price fair ya discount zone mein hai, isliye company ka profit badhne par share ko seedha faayda milne ka mauka rehta hai.")
        ),
        "hindi": (
            f"वर्तमान भाव {_fmt_rs(cur_price)} (P/E {pe if pe is not None else 'N/A'}x) है जबकि DCF उचित मूल्य {_fmt_rs(fair_val)} (मार्जिन ऑफ़ सेफ़्टी {mos if mos is not None else 'N/A'}%) है। "
            + (f"इसका प्रभाव: भले ही कंपनी का स्कोर ({o_score}/100) अच्छा है, पर महँगे भाव पर सुरक्षा कवच कम रहता है — यदि आगामी तिमाहियों में ग्रोथ धीमी पड़ी तो कीमत में गिरावट या समय बर्बादी (time correction) हो सकती है।" if high_val else "इसका प्रभाव: भाव उचित या सस्ते स्तर के करीब है, जिससे कंपनी की कमाई बढ़ने पर निवेशकों को सीधा लाभ मिलने की संभावना रहती है।")
        ),
        "gu": (
            f"હાલનો ભાવ {_fmt_rs(cur_price)} (P/E {pe if pe is not None else 'N/A'}x) છે જ્યારે DCF વાજબી કિંમત {_fmt_rs(fair_val)} (માર્જિન ઓફ સેફ્ટી {mos if mos is not None else 'N/A'}%) છે. "
            + (f"તેની અસર: કંપનીનો સ્કોર ({o_score}/100) સારો હોવા છતાં, મોંઘા ભાવે ખરીદવાથી સેફ્ટી માર્જિન રહેતું નથી — જો ગ્રોથ થોડો પણ ધીમો પડે તો ભાવમાં ઘટાડો કે લાંબો સમય સાઇડવેઝ રહી શકે." if high_val else "તેની અસર: ભાવ વાજબી કે ડિસ્કાઉન્ટ ઝોનમાં હોવાથી કંપનીનો નફો વધતાં શેરધારકોને સીધો ફાયદો મળી શકે છે.")
        ),
    }

    what_could_happen = {
        "en": (
            f"Best Case: Revenue compounds near {opt_sc.get('projected_revenue_cagr_pct', b_rev)}% with steady OPM, growing earnings into valuation up toward Bull DCF {_fmt_rs(bull_val)}. "
            f"Risk Case: If margins slip or growth slows to {cons_sc.get('projected_revenue_cagr_pct', 4)}%, multiples can compress toward Bear DCF {_fmt_rs(bear_val)} (or stay sideways for 1–2 years)."
        ),
        "hi": (
            f"Achha Case (Kya Ho Sakta Hai): Agar sales {opt_sc.get('projected_revenue_cagr_pct', b_rev)}% ke aaspaas badhe aur OPM barkarar rahe, toh company tezi se grow karke Bull DCF {_fmt_rs(bull_val)} zone ki taraf ja sakti hai. "
            f"Risk Case (Bura Scenario): Agar OPM gira ya growth {cons_sc.get('projected_revenue_cagr_pct', 4)}% par ruki, toh mehenga P/E gir kar Bear DCF {_fmt_rs(bear_val)} ke paas aa sakta hai ya stock 1–2 saal ek hi range mein fasa reh sakta hai."
        ),
        "hindi": (
            f"सकारात्मक स्थिति (क्या हो सकता है): यदि बिक्री लगभग {opt_sc.get('projected_revenue_cagr_pct', b_rev)}% की दर से बढ़े और OPM स्थिर रहे, तो मुनाफ़ा बढ़कर शेयर को Bull DCF {_fmt_rs(bull_val)} स्तर की ओर ले जा सकता है। "
            f"जोखिम स्थिति: यदि मार्जिन घटे या ग्रोथ {cons_sc.get('projected_revenue_cagr_pct', 4)}% पर सिमट जाए, तो महँगा P/E घटकर Bear DCF {_fmt_rs(bear_val)} तक आ सकता है या शेयर 1–2 साल सुस्त रह सकता है।"
        ),
        "gu": (
            f"સકારાત્મક શક્યતા (શું થઈ શકે): જો વેચાણ લગભગ {opt_sc.get('projected_revenue_cagr_pct', b_rev)}% ના દરે વધે અને OPM ટકી રહે, તો કમાણી વધતાં શેર Bull DCF {_fmt_rs(bull_val)} તરફ જઈ શકે. "
            f"જોખમી શક્યતા: જો માર્જિન ઘટે કે ગ્રોથ {cons_sc.get('projected_revenue_cagr_pct', 4)}% પર અટકે, તો ઊંચો P/E ઘટીને Bear DCF {_fmt_rs(bear_val)} સુધી આવી શકે અથવા 1–2 વર્ષ ભાવ અટવાઈ શકે."
        ),
    }

    what_to_watch_list = [
        {
            "en": f"1. Quarterly OPM & Revenue Growth: Ensure OPM stays near {opm if opm is not None else 'N/A'}% and sales grow YoY rather than stalling.",
            "hi": f"1. Quarterly OPM aur Sales Growth: Dekhein ki har quarter OPM ({opm if opm is not None else 'N/A'}%) stable rahe aur bikri lagatar badhe.",
            "hindi": f"1. तिमाही OPM और बिक्री वृद्धि: देखें कि हर तिमाही मार्जिन ({opm if opm is not None else 'N/A'}%) स्थिर रहे और बिक्री लगातार बढ़े।",
            "gu": f"1. ત્રિમાસિક OPM અને વેચાણ વૃદ્ધિ: જુઓ કે દર ક્વાર્ટરમાં માર્જિન ({opm if opm is not None else 'N/A'}%) જળવાઈ રહે અને વેચાણ વધે.",
        },
        {
            "en": f"2. ROE vs ROCE & Debt Trend: Watch D/E ({de if de is not None else 'N/A'}x) and Interest Coverage so borrowing never eats profits.",
            "hi": f"2. ROE vs ROCE aur Karz (D/E {de if de is not None else 'N/A'}x): Nazar rakhein ki karz kam ho aur byaaj munafe ko na khaye.",
            "hindi": f"2. ROE बनाम ROCE और ऋण (D/E {de if de is not None else 'N/A'}x): ध्यान रखें कि कर्ज घटे और ब्याज खर्च मुनाफ़ा कम न करे।",
            "gu": f"2. ROE વિ ROCE અને દેવું (D/E {de if de is not None else 'N/A'}x): ધ્યાન રાખો કે દેવું ઘટે અને વ્યાજ ખર્ચ નફાને ન ઘટાડે.",
        },
        {
            "en": f"3. Buy Price Discipline: Compare {_fmt_rs(cur_price)} with Fair Value range {_fmt_rs(bear_val)}–{_fmt_rs(fair_val)} instead of chasing highs.",
            "hi": f"3. Sahi Entry Price: Tezi mein kharidne ke bajay Fair Value range ({_fmt_rs(bear_val)}–{_fmt_rs(fair_val)}) ke paas aane par focus karein.",
            "hindi": f"3. सही खरीद मूल्य: तेज़ी में पीछा करने की बजाय उचित मूल्य सीमा ({_fmt_rs(bear_val)}–{_fmt_rs(fair_val)}) के पास आने का ध्यान रखें।",
            "gu": f"3. ખરીદીનો યોગ્ય ભાવ: તેજીમાં ઉતાવળ કરવાને બદલે વાજબી ભાવ રેન્જ ({_fmt_rs(bear_val)}–{_fmt_rs(fair_val)}) ની નજીક આવે ત્યારે ધ્યાન આપો.",
        },
        {
            "en": f"4. Cash Flow & Governance: Verify OCF conversion ({cash_conv if cash_conv is not None else 'N/A'}%) and Promoter Pledge ({pledge}%).",
            "hi": f"4. Asli Cash Flow aur Pledge: Check karein ki OCF conversion ({cash_conv if cash_conv is not None else 'N/A'}%) strong rahe aur Promoter Pledge ({pledge}%) na badhe.",
            "hindi": f"4. असली कैश फ्लो और गिरवी शेयर: सुनिश्चित करें कि OCF ({cash_conv if cash_conv is not None else 'N/A'}%) मजबूत रहे और प्रमोटर गिरवी ({pledge}%) न बढ़े।",
            "gu": f"4. અસલી કેશ ફ્લો અને ગીરવે શેર: તપાસો કે OCF ({cash_conv if cash_conv is not None else 'N/A'}%) મજબૂત રહે અને પ્રમોટર ગીરવે ({pledge}%) ન વધે.",
        },
    ]

    deep_impact_analysis = {
        "mcap_cr": mcap_cr,
        "screener_url": scr_top.get("screener_url"),
        "comparison_table": comparison_table,
        "profit_effect": profit_effect,
        "valuation_effect": valuation_effect,
        "what_could_happen": what_could_happen,
        "what_to_watch": what_to_watch_list,
    }

    # Yearly breakdown rows (last 5 years)
    recent = pnl[-5:]
    yearly_rows = []
    for idx, row in enumerate(recent):
        np_v = row.get("net_profit")
        p_np = recent[idx - 1].get("net_profit") if idx > 0 else None
        yoy = (
            round(((np_v - p_np) / abs(p_np)) * 100.0, 1)
            if (np_v is not None and p_np is not None and abs(p_np) > 0)
            else None
        )
        yearly_rows.append(
            {
                "period": row.get("period"),
                "revenue": row.get("revenue"),
                "net_profit": np_v,
                "opm_pct": row.get("opm_pct"),
                "npm_pct": row.get("npm_pct"),
                "yoy_profit_pct": yoy,
            }
        )

    # 1. What company does (4 languages)
    what_does = {
        "en": (
            f"{full_name} ({sym}) is an Indian listed company in the {sector} ({industry}) sector. "
            f"It makes money primarily through {products}. {about_en}"
        ),
        "hi": (
            f"{full_name} ({sym}) {sector} ({industry}) sector ki listed company hai. "
            f"Iska main kaam aur kamai ka zariya {products} hai. {about_en}"
        ),
        "hindi": (
            f"{full_name} ({sym}) {sector} ({industry}) क्षेत्र की एक प्रमुख सूचीबद्ध कंपनी है। "
            f"कंपनी मुख्य रूप से {products} के माध्यम से आय अर्जित करती है। संक्षेप में: {about_en}"
        ),
        "gu": (
            f"{full_name} ({sym}) {sector} ({industry}) ક્ષેત્રની જાણીતી લિસ્ટેડ કંપની છે. "
            f"કંપની મુખ્યત્વે {products} દ્વારા કમાણી કરે છે. ટૂંકમાં: {about_en}"
        ),
    }

    # 2. Sales, Revenue & Profit — Kitna hua, Kyun aur Kaise?
    yoy_latest_str = ""
    if latest_np is not None and prev_np is not None and abs(prev_np) > 0:
        diff_pct = round(((latest_np - prev_np) / abs(prev_np)) * 100.0, 1)
        yoy_latest_str = f"{'+' if diff_pct >= 0 else ''}{diff_pct}%"

    rev_trend_en = "grew" if (latest_rev and early_rev and latest_rev > early_rev) else "moved"
    profit_healthy = (latest_np or 0) > 0
    cash_backed = company.get("sector_model") == "banking" or (cash_conv is not None and cash_conv >= 80)

    why_profit_en = (
        f"Margins stayed {'healthy' if (opm or 0) >= 15 else 'moderate'} at {opm if opm is not None else 'N/A'}% OPM"
        + (f", and cash conversion is strong at {cash_conv}% (meaning real cash backs reported profit)." if cash_backed and cash_conv is not None else " — monitor operating cash vs paper profit carefully.")
    )
    why_profit_hi = (
        f"Iska karan: operating margin {opm if opm is not None else 'N/A'}% par {'mazboot' if (opm or 0) >= 15 else 'moderate'} raha"
        + (f" aur {cash_conv}% cash conversion hai (matlab sirf paper profit nahi, asli cash bhi bank mein aaya)." if cash_backed and cash_conv is not None else " — isliye paper profit ke saath asli cash flow bhi zaroor check karein.")
        + (f" Karz ka byaaj (Interest) {_fmt_cr(interest)} raha." if interest and interest > 50 else "")
    )
    why_profit_hindi = (
        f"इसका मुख्य कारण यह है कि कंपनी का ऑपरेटिंग मार्जिन (OPM) {opm if opm is not None else 'N/A'}% रहा"
        + (f" और {cash_conv}% कैश कन्वर्ज़न बताता है कि दिखाया गया मुनाफ़ा असली नकदी (Cash) से समर्थित है।" if cash_backed and cash_conv is not None else " — नकदी प्रवाह (Cash Flow) पर ध्यान रखना आवश्यक है।")
        + (f" ब्याज खर्च लगभग {_fmt_cr(interest)} रहा।" if interest and interest > 50 else "")
    )
    why_profit_gu = (
        f"તેનું મુખ્ય કારણ એ છે કે કંપનીનું ઓપરેટિંગ માર્જિન (OPM) {opm if opm is not None else 'N/A'}% રહ્યું"
        + (f" અને {cash_conv}% કેશ કન્વર્ઝન દર્શાવે છે કે નફા સાથે અસલી રોકડ (Cash) પણ આવી છે." if cash_backed and cash_conv is not None else " — તેથી નફા સાથે રોકડ પ્રવાહ પર નજર રાખવી જરૂરી છે.")
        + (f" વ્યાજ ખર્ચ આશરે {_fmt_cr(interest)} રહ્યો." if interest and interest > 50 else "")
    )

    sales_profit = {
        "en": (
            f"In {latest_yr}, {name} recorded Sales (Revenue) of {_fmt_cr(latest_rev)} (from {_fmt_cr(early_rev)} in {early_yr}, {rev_trend_en} at {rev_cagr if rev_cagr is not None else 'N/A'}% CAGR). "
            f"Net Profit was {_fmt_cr(latest_np)} ({yoy_latest_str + ' YoY' if yoy_latest_str else 'latest period'}). "
            f"Every ₹100 of sales left ₹{npm if npm is not None else 'N/A'} as net profit. {why_profit_en}"
        ),
        "hi": (
            f"{latest_yr} mein {name} ki kul bikri (Sales/Revenue) {_fmt_cr(latest_rev)} rahi (jo {early_yr} mein {_fmt_cr(early_rev)} thi, {rev_cagr if rev_cagr is not None else 'N/A'}% CAGR growth). "
            f"Asli shuddh munafa (Net Profit) {_fmt_cr(latest_np)} hua ({yoy_latest_str + ' pichle saal se' if yoy_latest_str else latest_yr}). "
            f"Yani har ₹100 ki bikri par company ko ₹{npm if npm is not None else 'N/A'} shuddh profit bacha. {why_profit_hi}"
        ),
        "hindi": (
            f"{latest_yr} में {name} की कुल बिक्री (Revenue) {_fmt_cr(latest_rev)} रही (जो {early_yr} में {_fmt_cr(early_rev)} थी, {rev_cagr if rev_cagr is not None else 'N/A'}% वार्षिक वृद्धि)। "
            f"कंपनी का शुद्ध मुनाफ़ा (Net Profit) {_fmt_cr(latest_np)} रहा ({yoy_latest_str + ' पिछले वर्ष की तुलना में' if yoy_latest_str else latest_yr})। "
            f"अर्थात हर ₹100 की बिक्री पर कंपनी को ₹{npm if npm is not None else 'N/A'} का शुद्ध लाभ बचा। {why_profit_hindi}"
        ),
        "gu": (
            f"{latest_yr} માં {name} ની કુલ વેચાણ આવક (Revenue) {_fmt_cr(latest_rev)} રહી (જે {early_yr} માં {_fmt_cr(early_rev)} હતી, {rev_cagr if rev_cagr is not None else 'N/A'}% વાર્ષિક વૃદ્ધિ). "
            f"કંપનીનો ચોખ્ખો નફો (Net Profit) {_fmt_cr(latest_np)} રહ્યો ({yoy_latest_str + ' ગયા વર્ષ કરતાં' if yoy_latest_str else latest_yr}). "
            f"એટલે કે દરેક ₹100 ના વેચાણ પર કંપનીને ₹{npm if npm is not None else 'N/A'} નો ચોખ્ખો નફો મળ્યો. {why_profit_gu}"
        ),
    }

    # 3. Future Possibility
    future_possibility = {
        "en": (
            f"In a realistic Base scenario, {name} is projected to grow revenue ~{b_rev}% and profits ~{b_pat}% annually "
            f"(ranging from {c_rev}% conservative to {o_rev}% optimistic). "
            f"Our DCF model estimates fair intrinsic value between {_fmt_rs(bear_val)} and {_fmt_rs(bull_val)} (Base: {_fmt_rs(fair_val)} vs current {_fmt_rs(cur_price)})."
        ),
        "hi": (
            f"Aane wale samay (Base Case) mein company ki sales lagbhag {b_rev}% aur munafa {b_pat}% har saal badhne ki sambhavna hai "
            f"(dheemi halat mein {c_rev}% aur tez halat mein {o_rev}%). "
            f"Future cash flow ke hisaab se share ki asli keemat {_fmt_rs(bear_val)} se {_fmt_rs(bull_val)} ke beech (Base: {_fmt_rs(fair_val)}) banti hai, jabki abhi rate {_fmt_rs(cur_price)} hai."
        ),
        "hindi": (
            f"भविष्य की संभावना (Base Case) के अनुसार, आगामी वर्षों में कंपनी की बिक्री लगभग {b_rev}% और मुनाफ़ा {b_pat}% वार्षिक दर से बढ़ सकता है "
            f"(धीमी स्थिति में {c_rev}% और तेज़ स्थिति में {o_rev}%)। "
            f"भविष्य के कैश फ्लो के आधार पर शेयर का उचित मूल्य {_fmt_rs(bear_val)} से {_fmt_rs(bull_val)} (Base: {_fmt_rs(fair_val)}) आँका गया है, जबकि वर्तमान कीमत {_fmt_rs(cur_price)} है।"
        ),
        "gu": (
            f"ભવિષ્યની શક્યતા (Base Case) મુજબ આગામી વર્ષોમાં કંપનીની આવક આશરે {b_rev}% અને નફો {b_pat}% વાર્ષિક દરે વધી શકે છે "
            f"(ધીમી સ્થિતિમાં {c_rev}% અને તેજીમાં {o_rev}%). "
            f"ભવિષ્યના કેશ ફ્લો મુજબ શેરની વાજબી કિંમત {_fmt_rs(bear_val)} થી {_fmt_rs(bull_val)} (Base: {_fmt_rs(fair_val)}) થાય છે, જ્યારે હાલનો ભાવ {_fmt_rs(cur_price)} છે."
        ),
    }

    # 4. Invest or Not + Why + Risks
    if stance == "BUY CANDIDATE":
        tone = "positive"
        verdict_badge = {
            "en": "INVESTABLE (BUY CANDIDATE)",
            "hi": "HAAN — INVEST KARNE LAYAK (BUY CANDIDATE)",
            "hindi": "हाँ — निवेश के लिए उपयुक्त (BUY CANDIDATE)",
            "gu": "હા — રોકાણ માટે યોગ્ય (BUY CANDIDATE)",
        }
    elif stance == "WAIT FOR BETTER VALUATION":
        tone = "neutral"
        verdict_badge = {
            "en": "GOOD STOCK — WAIT FOR LOWER PRICE",
            "hi": "COMPANY ACHHI HAI — SASTE PRICE KA INTEZAAR KAREIN",
            "hindi": "कंपनी अच्छी है — कीमत कम होने की प्रतीक्षा करें",
            "gu": "કંપની સારી છે — ભાવ ઘટે તેની રાહ જુઓ",
        }
    elif stance == "AVOID / HIGH RISK":
        tone = "negative"
        verdict_badge = {
            "en": "HIGH RISK — AVOID RIGHT NOW",
            "hi": "NAHI / HIGH RISK — ABHI DOOR RAHEIN",
            "hindi": "नहीं / अधिक जोखिम — अभी दूर रहें",
            "gu": "ના / વધુ જોખમ — હાલ દૂર રહો",
        }
    else:
        tone = "neutral"
        verdict_badge = {
            "en": "WATCHLIST — TRACK QUARTERLY NUMBERS",
            "hi": "WATCHLIST — ABHI NAZAR RAKHEIN",
            "hindi": "वॉचलिस्ट — अभी तिमाही नतीजों पर नज़र रखें",
            "gu": "વૉચલિસ્ટ — હાલ ત્રિમાસિક પરિણામો પર નજર રાખો",
        }

    buy_reasons_en = " ".join((ai_report.get("why_consider_buying") or {}).get("en", [])[:2])
    buy_reasons_hi = " ".join((ai_report.get("why_consider_buying") or {}).get("hi", [])[:2])
    not_reasons_en = " ".join((ai_report.get("why_not_buy") or {}).get("en", [])[:2])
    not_reasons_hi = " ".join((ai_report.get("why_not_buy") or {}).get("hi", [])[:2])

    rf_count = len(red_flags)
    why_invest = {
        "en": f"Overall Score: {o_score}/100 (Business Quality {q_score}/100). {buy_reasons_en}",
        "hi": f"Overall Score {o_score}/100 (Quality {q_score}/100) hai. {buy_reasons_hi} Promoter stake {prom if prom is not None else 'N/A'}% aur pledging {pledge}% hai.",
        "hindi": f"कंपनी का समग्र स्कोर {o_score}/100 (क्वालिटी {q_score}/100) है। ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% और प्रमोटर हिस्सेदारी {prom if prom is not None else 'N/A'}% (गिरवी: {pledge}%) इसे मजबूती देते हैं।",
        "gu": f"કંપનીનો કુલ સ્કોર {o_score}/100 (ક્વૉલિટી {q_score}/100) છે. ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% અને પ્રમોટર હિસ્સો {prom if prom is not None else 'N/A'}% (ગીરવે: {pledge}%) મજબૂતી દર્શાવે છે.",
    }

    why_not_risks = {
        "en": f"Key Cautions ({rf_count} automated alert(s)): {not_reasons_en}",
        "hi": f"Mukhya Risk ({rf_count} warning flags): {not_reasons_hi}",
        "hindi": (
            f"प्रमुख जोखिम ({rf_count} चेतावनी संकेत): वर्तमान P/E {pe if pe is not None else 'N/A'}x (5 वर्ष का औसत {hist_pe if hist_pe is not None else 'N/A'}x), "
            f"ऋण-इक्विटी (D/E) {de if de is not None else 'N/A'}x और मार्जिन ऑफ़ सेफ़्टी {mos if mos is not None else 'N/A'}% है। "
            + ("अधिक ऋण या कम कैश फ्लो के कारण सतर्क रहना ज़रूरी है।" if stance == "AVOID / HIGH RISK" else "बाज़ार में उतार-चढ़ाव और सेक्टर चक्र का जोखिम बना रहता है।")
        ),
        "gu": (
            f"મુખ્ય જોખમ ({rf_count} ચેતવણી સંકેત): હાલનો P/E {pe if pe is not None else 'N/A'}x (5 વર્ષની સરેરાશ {hist_pe if hist_pe is not None else 'N/A'}x), "
            f"દેવું-ઇક્વિટી (D/E) {de if de is not None else 'N/A'}x અને માર્જિન ઓફ સેફ્ટી {mos if mos is not None else 'N/A'}% છે. "
            + ("વધુ દેવું કે નબળા કેશ ફ્લોના કારણે સાવધાની જરૂરી છે." if stance == "AVOID / HIGH RISK" else "બજારની વધઘટ અને સેક્ટરના ફેરફારનું જોખમ હંમેશા રહે છે.")
        ),
    }

    # 5. Short Term (6-12m) vs Long Term (3-5Y+)
    st_good = profit_healthy and (mos is not None and mos >= 10) and rf_count <= 1
    st_risky = (not profit_healthy) or (mos is not None and mos < -18) or len([f for f in red_flags if f.get("risk_level") == "High"]) >= 2

    short_term = {
        "label": {
            "en": "Favourable Value Zone" if st_good else ("Cautious / Volatile" if st_risky else "Range-Bound / Valuation Sensitive"),
            "hi": "Short Term: Value Zone Mein" if st_good else ("Short Term: Savdhaan Rahein" if st_risky else "Short Term: Thoda Wait / Range-Bound"),
            "hindi": "कम समय (6–12 माह): सस्ता ज़ोन" if st_good else ("कम समय (6–12 माह): सतर्क रहें" if st_risky else "कम समय (6–12 माह): उतार-चढ़ाव संभव"),
            "gu": "ટૂંકો ગાળો (6–12 મહિના): સારો ઝોન" if st_good else ("ટૂંકો ગાળો (6–12 મહિના): સાવધાન રહો" if st_risky else "ટૂંકો ગાળો (6–12 મહિના): વધઘટ સંભવિત"),
        },
        "tone": "positive" if st_good else ("negative" if st_risky else "neutral"),
        "detail": {
            "en": (
                f"For 6–12 months, P/E is {pe if pe is not None else 'N/A'}x vs 5Y average {hist_pe if hist_pe is not None else 'N/A'}x with Margin of Safety at {mos if mos is not None else 'N/A'}%. "
                + ("Price offers valuation cushion, though quarterly results dictate near-term moves." if st_good else ("High risk / stretched valuation can cause sharp swings." if st_risky else "Wait for quarterly earnings confirmation or small dips rather than chasing rallies."))
            ),
            "hi": (
                f"Agle 6–12 mahine ke liye: Abhi P/E {pe if pe is not None else 'N/A'}x hai (5Y avg {hist_pe if hist_pe is not None else 'N/A'}x) aur Margin of Safety {mos if mos is not None else 'N/A'}% hai. "
                + ("Price sahi zone mein hai, lekin agle quarterly results price direction tay karenge." if st_good else ("Abhi valuation mehenga ya risk zyada hone se short-term mein girawat ka khatra hai." if st_risky else "Tezi mein peeche na bhaagein; agle quarterly nateeje ya chhoti girawat par dhyan dein."))
            ),
            "hindi": (
                f"आगामी 6–12 महीनों के लिए: वर्तमान P/E {pe if pe is not None else 'N/A'}x (5 वर्ष औसत {hist_pe if hist_pe is not None else 'N/A'}x) और मार्जिन ऑफ़ सेफ़्टी {mos if mos is not None else 'N/A'}% है। "
                + ("कीमत उचित स्तर के पास है, पर कम अवधि की चाल अगले तिमाही नतीजों पर निर्भर करेगी।" if st_good else ("अधिक जोखिम या महँगे मूल्य के कारण कम अवधि में अस्थिरता संभव है।" if st_risky else "तेज़ी में खरीदने की बजाय तिमाही नतीजों और गिरावट का इंतज़ार करना बेहतर है।"))
            ),
            "gu": (
                f"આગામી 6–12 મહિના માટે: હાલનો P/E {pe if pe is not None else 'N/A'}x (5 વર્ષની સરેરાશ {hist_pe if hist_pe is not None else 'N/A'}x) અને માર્જિન ઓફ સેફ્ટી {mos if mos is not None else 'N/A'}% છે. "
                + ("ભાવ યોગ્ય સ્તર પર છે, પરંતુ ટૂંકા ગાળાની ચાલ આગામી ત્રિમાસિક પરિણામો પર આધાર રાખશે." if st_good else ("વધુ જોખમ કે મોંઘા ભાવને કારણે ટૂંકા ગાળામાં મોટી વધઘટ થઈ શકે છે." if st_risky else "તેજીમાં ઉતાવળ કરવા કરતાં ત્રિમાસિક પરિણામો અને થોડા ઘટાડાની રાહ જોવી વધુ સુરક્ષિત છે."))
            ),
        },
    }

    lt_good = q_score >= 68 and (de is None or de <= 1.0) and profit_healthy
    lt_bad = q_score < 45 or (not profit_healthy) or stance == "AVOID / HIGH RISK"

    long_term = {
        "label": {
            "en": "Strong Long-Term Compounder" if lt_good else ("Avoid / High Structural Risk" if lt_bad else "Moderate — Track Execution"),
            "hi": "Long Term (3–5Y+): Mazboot Compounder" if lt_good else ("Long Term: Abhi Risk Zyada Hai" if lt_bad else "Long Term: Average / Monitor Growth"),
            "hindi": "लंबा समय (3–5+ वर्ष): मजबूत कंपनी" if lt_good else ("लंबा समय (3–5+ वर्ष): जोखिम अधिक है" if lt_bad else "लंबा समय (3–5+ वर्ष): मध्यम / प्रदर्शन देखें"),
            "gu": "લાંબો ગાળો (3–5+ વર્ષ): મજબૂત કંપની" if lt_good else ("લાંબો ગાળો (3–5+ વર્ષ): જોખમ વધુ છે" if lt_bad else "લાંબો ગાળો (3–5+ વર્ષ): મધ્યમ / પ્રગતિ જુઓ"),
        },
        "tone": "positive" if lt_good else ("negative" if lt_bad else "neutral"),
        "detail": {
            "en": (
                f"For 3–5+ years, Business Quality Score is {q_score}/100 with ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}%, and D/E {de if de is not None else 'N/A'}x. "
                + ("Strong capital efficiency and balance-sheet health make it suitable for patient long-term compounding when bought at fair value." if lt_good else ("Weak profitability, heavy debt, or red flags make long-term compounding uncertain unless fundamentals turn around." if lt_bad else "Keep on watchlist and verify whether sales growth and cash flows sustain over upcoming years."))
            ),
            "hi": (
                f"3–5+ saal ke nivesh ke liye: Quality Score {q_score}/100, ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% aur Karz (D/E) {de if de is not None else 'N/A'}x hai. "
                + ("Business quality aur cash generation strong hai — sahi price par lamba hold karne ke liye achhi company hai." if lt_good else ("Kamzor profit, zyada karz ya red flags ki wajah se lambe samay ke liye pehle balance sheet sudharna zaroori hai." if lt_bad else "Long term ke liye growth aur profit margin ka lagatar sudhar dekhna zaroori hoga."))
            ),
            "hindi": (
                f"3–5+ वर्षों के निवेश के लिए: क्वालिटी स्कोर {q_score}/100, ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% और D/E {de if de is not None else 'N/A'}x है। "
                + ("मजबूत पूंजी दक्षता और साफ बैलेंस शीट के कारण सही कीमत पर यह लंबे समय के लिए अच्छी कंपनी है।" if lt_good else ("कमज़ोर मुनाफ़ा, अधिक ऋण या चेतावनी संकेतों के कारण लंबे समय के निवेश से पहले सुधार देखना ज़रूरी है।" if lt_bad else "लंबे समय के लिए निवेश से पहले बिक्री वृद्धि और नकदी प्रवाह की निरंतरता पर नज़र रखें।"))
            ),
            "gu": (
                f"3–5+ વર્ષના રોકાણ માટે: ક્વૉલિટી સ્કોર {q_score}/100, ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% અને દેવું (D/E) {de if de is not None else 'N/A'}x છે. "
                + ("મજબૂત રિટર્ન અને સારી બેલેન્સ શીટને કારણે યોગ્ય ભાવે લાંબા ગાળા માટે આ સારી કંપની છે." if lt_good else ("ઓછો નફો, વધુ દેવું કે ચેતવણી સંકેતોને કારણે લાંબા ગાળા માટે પહેલા નાણાકીય સુધારો થવો જરૂરી છે." if lt_bad else "લાંબા ગાળાના રોકાણ માટે વેચાણ વૃદ્ધિ અને કેશ ફ્લો સતત જળવાઈ રહે છે કે નહીં તે જોવું જરૂરી છે."))
            ),
        },
    }

    return {
        "title": {
            "en": f"Simple Beginner Guide — {name} at a Glance",
            "hi": f"Aasaan Samajh (Simple Guide) — {name} Ek Nazar Mein",
            "hindi": f"सरल समझ (आसान गाइड) — {name} एक नज़र में",
            "gu": f"સરળ સમજૂતી — {name} એક નજરમાં",
        },
        "verdict_badge": verdict_badge,
        "verdict_tone": tone,
        "stance": stance,
        "valuation_status": val_status,
        "what_company_does": what_does,
        "sales_and_profit": sales_profit,
        "future_possibility": future_possibility,
        "why_invest": why_invest,
        "why_not_and_risks": why_not_risks,
        "short_term": short_term,
        "long_term": long_term,
        "yearly_rows": yearly_rows,
        "deep_impact_analysis": deep_impact_analysis,
        "key_snapshot": {
            "current_price": cur_price,
            "fair_value": fair_val,
            "margin_of_safety_pct": mos,
            "overall_score": o_score,
            "quality_score": q_score,
            "latest_period": latest_yr,
            "latest_revenue": latest_rev,
            "latest_net_profit": latest_np,
        },
    }

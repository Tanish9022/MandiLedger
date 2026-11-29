"""Turns a spoken transcript into structured fields. Rule-based, so it never invents data."""
import re

DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
LOT = r"(?:\b(?:lot|lott|plot|lord|log)\b|(?:लॉट|लोट))\s*(\d+)"
RATE = r"(?:rate|रेट|भाव|दर)\s*(\d+(?:\.\d+)?)"
BUYER = r"(?:buyer|खरीदार|खरेदीदार|ग्राहक)\s+([^,\d]+)"
ADV = r"(?:advance|अॅडव्हान्स|ॲडव्हान्स|एडवांस|अडवांस)"
CRATES = r"(\d+)\s*(?:crates?|क्रेट|कैरेट)"
KILO = r"(\d+(?:\.\d+)?)\s*(?:kilograms?|kilos?|kgs?|किलो)"
CROPS = {"tamatar": "Tomato", "tomato": "Tomato", "टोमॅटो": "Tomato", "टमाटर": "Tomato",
         "kanda": "Onion", "pyaz": "Onion", "onion": "Onion", "कांदा": "Onion", "प्याज": "Onion",
         "batata": "Potato", "aloo": "Potato", "potato": "Potato", "बटाटा": "Potato", "आलू": "Potato"}

NUM_WORDS = {
    # English 0-99
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
    "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    # Romanized Hindi / Marathi
    "ek": 1, "don": 2, "do": 2, "teen": 3, "char": 4, "paach": 5, "panch": 5, "pach": 5, "saha": 6, "chhah": 6,
    "saat": 7, "sat": 7, "aath": 8, "ath": 8, "nau": 9, "das": 10, "daha": 10,
    "bees": 20, "vees": 20, "tees": 30, "chalis": 40, "pachas": 50, "pannas": 50, "saath": 60, "sattar": 70,
    "assi": 80, "nabbe": 90, "navvad": 90,
    # Hindi & Marathi shared / Devanagari 0-99
    "शून्य": 0, "एक": 1, "दो": 2, "दोन": 2, "तीन": 3, "चार": 4, "पाँच": 5, "पांच": 5, "पाच": 5,
    "छह": 6, "छः": 6, "सहा": 6, "सात": 7, "आठ": 8, "नौ": 9, "नऊ": 9, "दस": 10, "दहा": 10,
    "ग्यारह": 11, "अकरा": 11, "बारह": 12, "बारा": 12, "तेरह": 13, "तेरा": 13, "चौदह": 14, "चौदा": 14,
    "पंद्रह": 15, "पन्द्रह": 15, "पंधरा": 15, "सोलह": 16, "सोळा": 16, "सत्रह": 17, "सतरा": 17,
    "अठारह": 18, "अठरा": 18, "उन्नीस": 19, "एकोणीस": 19, "बीस": 20, "वीस": 20,
    "इक्कीस": 21, "एकवीस": 21, "बाईस": 22, "बावीस": 22, "तेईस": 23, "तेवीस": 23, "चौबीस": 24, "चोवीस": 24,
    "पच्चीस": 25, "पंचवीस": 25, "छब्बीस": 26, "सव्वीस": 26, "सत्ताईस": 27, "सत्तावीस": 27,
    "अट्ठाईस": 28, "अठ्ठावीस": 28, "उनतीस": 29, "एकोणतीस": 29, "तीस": 30,
    "इकतीस": 31, "एकतीस": 31, "बत्तीस": 32, "तैंतीस": 33, "तेहतीस": 33, "तेतीस": 33,
    "चौंतीस": 34, "चौतीस": 34, "पैंतीस": 35, "पस्तीस": 35, "छत्तीस": 36, "सैंतीस": 37, "सदतीस": 37,
    "अड़तीस": 38, "अडतीस": 38, "उनतालीस": 39, "एकोणचाळीस": 39, "चालीस": 40, "चाळीस": 40,
    "इकतालीस": 41, "एकेचाळीस": 41, "बयालीस": 42, "बेचाळीस": 42, "तैंतालीस": 43, "त्रेचाळीस": 43,
    "चवालीस": 44, "चव्वेचाळीस": 44, "पैंतालीस": 45, "पंचेचाळीस": 45,
    "छियालीस": 46, "सेहेचाळीस": 46, "शेचाळीस": 46, "सैंतालीस": 47, "सत्तेचाळीस": 47,
    "अड़तालीस": 48, "अठ्ठेचाळीस": 48, "उनचास": 49, "एकोणपन्नास": 49, "पचास": 50, "पन्नास": 50,
    "इक्यावन": 51, "एकावन्न": 51, "बावन": 52, "बावन्न": 52, "तिरपन": 53, "त्रेपन्न": 53,
    "चौवन": 54, "चोपन्न": 54, "पचपन": 55, "पंचावन्न": 55, "छप्पन": 56, "छप्पन्न": 56,
    "सत्तावन": 57, "सत्तावन्न": 57, "अट्ठावन": 58, "अठ्ठावन्न": 58, "उनसठ": 59, "एकोणसाठ": 59, "साठ": 60,
    "इकसठ": 61, "एकसष्ट": 61, "बासठ": 62, "बासष्ट": 62, "तिरसठ": 63, "त्रेसष्ट": 63,
    "चौंसठ": 64, "चौसष्ट": 64, "पैंसठ": 65, "पासष्ट": 65, "छियासठ": 66, "सहासष्ट": 66,
    "सड़सठ": 67, "सदुसष्ट": 67, "अड़सठ": 68, "अडुसष्ट": 68, "उनहत्तर": 69, "एकोणसत्तर": 69, "सत्तर": 70,
    "इकहत्तर": 71, "एकाहत्तर": 71, "बहत्तर": 72, "बाहत्तर": 72, "तिहत्तर": 73, "त्र्याहत्तर": 73,
    "चौहत्तर": 74, "चौऱ्याहत्तर": 74, "पचहत्तर": 75, "पंच्याहत्तर": 75, "छिहत्तर": 76, "शहात्तर": 76,
    "सतहत्तर": 77, "सत्याहत्तर": 77, "अठहत्तर": 78, "अठ्ठ्याहत्तर": 78, "उनासी": 79, "उन्यासी": 79, "एकोणऐंशी": 79,
    "अस्सी": 80, "ऐंशी": 80, "इक्यासी": 81, "एक्याऐंशी": 81, "बयासी": 82, "ब्याऐंशी": 82,
    "तिरासी": 83, "त्र्याऐंशी": 83, "चौरासी": 84, "चौऱ्याऐंशी": 84, "पचासी": 85, "पंच्याऐंशी": 85,
    "छियासी": 86, "शहाऐंशी": 86, "सत्तासी": 87, "सत्याऐंशी": 87, "अठासी": 88, "अट्ठासी": 88, "अठ्ठ्याऐंशी": 88,
    "नवासी": 89, "एकोणनव्वद": 89, "नब्बे": 90, "नव्वद": 90,
    "इक्यानवे": 91, "एक्याण्णव": 91, "बानवे": 92, "बयानवे": 92, "ब्याण्णव": 92,
    "तिरानवे": 93, "त्र्याण्णव": 93, "चौरानवे": 94, "चौऱ्याण्णव": 94,
    "पचानवे": 95, "पच्यानवे": 95, "पंच्याण्णव": 95, "छियानवे": 96, "शहाण्णव": 96,
    "सत्तानवे": 97, "सत्याण्णव": 97, "अट्ठानवे": 98, "अठानवे": 98, "अठ्ठ्याण्णव": 98,
    "निन्यानवे": 99, "नव्व्याण्णव": 99,
    # Marathi compound hundreds
    "एकशे": 100, "दोनशे": 200, "तीनशे": 300, "चारशे": 400, "पाचशे": 500,
    "सहाशे": 600, "सातशे": 700, "आठशे": 800, "नऊशे": 900,
}

SCALE_WORDS = {
    "hundred": 100, "sau": 100, "shambhar": 100, "सौ": 100, "शंभर": 100, "शे": 100,
    "thousand": 1000, "hazaar": 1000, "hajar": 1000, "हजार": 1000, "हज़ार": 1000,
    "lakh": 100000, "lac": 100000, "लाख": 100000,
}


def words_to_digits(text):
    """Convert spoken English, Hindi, and Marathi number words in text to digits."""
    tokens = re.split(r"(\s+|[,।?!]+)", text)
    out, total, current, active, pending_ws = [], 0, 0, False, ""

    def flush():
        nonlocal total, current, active, pending_ws
        if active:
            out.append(str(total + current))
            if pending_ws:
                out.append(pending_ws)
            total = current = 0
            active = False
            pending_ws = ""

    for i, tok in enumerate(tokens):
        if not tok:
            continue
        if tok.isspace():
            if active:
                pending_ws += tok
            else:
                out.append(tok)
            continue
        if re.fullmatch(r"[,।?!]+", tok):
            flush()
            out.append(tok)
            continue

        parts = tok.lower().split("-") if "-" in tok and all(p in NUM_WORDS or p in SCALE_WORDS for p in tok.lower().split("-")) else [tok]
        for part in parts:
            key = part.lower()
            if key in NUM_WORDS:
                pending_ws = ""
                current += NUM_WORDS[key]
                active = True
            elif key in SCALE_WORDS:
                pending_ws = ""
                scale = SCALE_WORDS[key]
                if scale == 100:
                    current = (current or 1) * 100
                else:
                    total += (current or 1) * scale
                    current = 0
                active = True
            elif active and key == "and":
                nxt = next((tokens[j].strip().lower() for j in range(i + 1, len(tokens)) if tokens[j].strip()), "")
                if nxt in NUM_WORDS or nxt in SCALE_WORDS:
                    pending_ws = ""
                else:
                    flush()
                    out.append(part)
            elif part.isdigit() and not active:
                nxt = next((tokens[j].strip().lower() for j in range(i + 1, len(tokens)) if tokens[j].strip()), "")
                if nxt in SCALE_WORDS:
                    current = int(part)
                    active = True
                else:
                    out.append(part)
            else:
                flush()
                out.append(part)
    flush()
    return "".join(out)


def norm(text):
    return words_to_digits(text.translate(DIGITS).lower().replace(",", " , "))


def _find(pattern, text):
    m = re.search(pattern, text)
    return m.group(1) if m else None


def match_farmer(text, farmers):
    exact = [f for f in farmers if f["name"].lower() in text]
    if exact:
        return exact
    return [f for f in farmers if f["name"].split()[0].lower() in text.split()]


def match_buyer(text, buyers):
    said = (_find(BUYER, text) or "").strip(" ,")
    known = next((b for b in buyers if b.lower() in text), None)
    return known or (said.title() if said else None), known is not None


def parse_auction(text, farmers, buyers):
    t = norm(text)
    p = {"lot": _find(LOT, t), "rate": _find(RATE, t), "crop": next((v for k, v in CROPS.items() if k in t), None)}
    adv = _find(r"(\d+)\s*" + ADV, t) or _find(ADV + r"\s*(\d+)", t)
    p["advance"] = float(adv) if adv else 0.0
    p["farmer_candidates"] = match_farmer(t, farmers)
    p["buyer"], p["buyer_known"] = match_buyer(t, buyers)
    p["rate"] = float(p["rate"]) if p["rate"] else None
    p["missing"] = [k for k in ("lot", "rate", "crop", "buyer") if not p[k]]
    if not p["farmer_candidates"]:
        p["missing"].append("farmer")
    return p


def parse_weight(text):
    t = norm(text)
    p = {"lot": _find(LOT, t), "crates": _find(CRATES, t), "weight": _find(KILO, t)}
    p["missing"] = [k for k, v in p.items() if k != "missing" and not v]
    if p["crates"]:
        p["crates"] = int(p["crates"])
    if p["weight"]:
        p["weight"] = float(p["weight"])
    return p

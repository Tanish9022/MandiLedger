"""Deterministic settlement maths. No AI, no guessing: same input, same rupees."""
from decimal import Decimal as D, ROUND_HALF_UP

# Example defaults only. Real rates are fixed by each market committee.
SETTINGS = {"commission_pct": D("6"), "hamali_per_crate": D("5")}


def q(x):
    return x.quantize(D("0.01"), ROUND_HALF_UP)


def settle(rate, weight_kg, crates, advance=0, settings=SETTINGS):
    rate, weight, adv = D(str(rate)), D(str(weight_kg)), D(str(advance))
    gross = q(rate * weight)
    commission = q(gross * settings["commission_pct"] / 100)
    hamali = q(D(str(crates)) * settings["hamali_per_crate"])
    net = q(gross - commission - hamali - adv)
    return {"gross": float(gross), "commission": float(commission), "hamali": float(hamali),
            "advance": float(adv), "farmer_net": float(net), "buyer_bill": float(gross)}

from collections import Counter
from pathlib import Path
import json, zipfile, csv, io, sys

root = Path(__file__).resolve().parents[1] / "data"


def read(name):
    return json.loads((root / (name + ".json")).read_text(encoding="utf-8"))


r, d, i = map(read, ["restaurants", "dishes", "intents"])
for rows, prefix, width, n in [(r, "R", 3, 120), (d, "D", 4, 3000)]:
    assert len(rows) == n and {x["id"] for x in rows} == {
        f"{prefix}{j:0{width}d}" for j in range(1, n + 1)
    }
    assert all(
        set(x) == set(rows[0]) and all(v is not None for v in x.values()) for x in rows
    )
    print(
        prefix,
        "duplicate records excluding IDs:",
        len(rows)
        - len(
            {
                json.dumps({k: v for k, v in x.items() if k != "id"}, sort_keys=True)
                for x in rows
            }
        ),
    )
assert Counter(x["restaurant_id"] for x in d) == {x["id"]: 25 for x in r}
assert len(i) == 40 and len({x["id"] for x in i}) == 40
assert all(
    type(x["is_open"]) == bool and -90 <= x["lat"] <= 90 and -180 <= x["lng"] <= 180
    for x in r
)
assert all(
    type(x["jain_friendly"]) == bool
    and x["veg_type"] in ["veg", "nonveg", "egg"]
    and 0 <= x["spice_level"] <= 5
    and x["price"] > 0
    and x["prep_minutes"] > 0
    for x in d
)
print("Cities:", Counter(x["city"] for x in r), "Open:", sum(x["is_open"] for x in r))
print("Spice:", Counter(x["spice_level"] for x in d))
print(
    "Diet:",
    Counter(x["veg_type"] for x in d),
    "Allergens:",
    Counter(a for x in d for a in x["allergens"]),
)
print(
    "Nonstandard descriptions:",
    [
        x["id"]
        for x in r
        if x["description"]
        != f"{x['cuisine']} favourites in {x['city']}, cooked fresh."
    ],
)
print("Distinct utterances:", len({x["text"] for x in i}))
if len(sys.argv) > 1:
    with zipfile.ZipFile(sys.argv[1]) as z:
        for name, rows in [("restaurants", r), ("dishes", d)]:
            data = csv.DictReader(
                io.StringIO(
                    z.read("twiggy_genie_v1/" + name + ".csv").decode("utf-8-sig")
                )
            )

            def convert(v):
                if isinstance(v, list):
                    return ";".join(v)
                return str(v).lower() if type(v) == bool else str(v)

            csvrows = list(data)
            assert len(csvrows) == len(rows)
            mismatches = Counter(
                k
                for a, b in zip(rows, csvrows)
                for k, v in a.items()
                if convert(v).lower() != b[k].lower()
            )
            print(name, "CSV vs JSON text differences:", mismatches)

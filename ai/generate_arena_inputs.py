"""
Deterministic / randomized input generator for Sunday Arena hidden tests.

Uses ONLY Python standard library modules — zero Gemini / AI calls, and zero
execution of user-submitted solution code.

Reads a JSON payload from stdin:
{
  "generatorType": "single_int" | "two_ints" | "multiple_ints" | "int_array" | "string" | "matrix" | "grid" | "custom",
  "params": { ... },
  "count": 10,
  "examples": [{ "input": "...", "output": "..." }],
  "customInputs": ["..."],
  "seed": 42
}

Prints RESULT_PREFIX + JSON:
{
  "ok": true,
  "inputs": [{ "input": "...", "kind": "edge"|"random"|"large", "check_brute": bool }],
  "summary": { "total": int, "edge": int, "random": int, "large": int, "bruteChecked": int },
  "warnings": [str]
}
"""

import json
import math
import random
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8")

RESULT_PREFIX = "__ARENA_INPUTS__"
MAX_COUNT = 30
MAX_INPUT_CHARS = 100_000
AUTO_SAFE_CHARS = 90_000
MAX_ARRAY_LEN = 20_000
MAX_STRING_LEN = 20_000
MAX_GRID_CELLS = 5_000
MAX_BRUTE_CHECK_SIZE = 200
MAX_BRUTE_CHECKS = 15
DEFAULT_SMALL_INT_BOUND = 1000
SUPPORTED_TYPES = {
    "single_int",
    "two_ints",
    "multiple_ints",
    "int_array",
    "string",
    "matrix",
    "grid",
    "custom",
}


def normalize(text):
    """Matches JudgeService.normalizeOutput for deduplication against examples."""
    return "\n".join(line.rstrip() for line in (str(text) if text is not None else "").replace("\r\n", "\n").split("\n")).strip()


def as_int(value, name, default=None):
    if value is None or value == "":
        if default is not None:
            return default
        raise ValueError(f"Missing integer parameter: {name}")
    if isinstance(value, bool):
        raise ValueError(f"Parameter '{name}' must be an integer.")
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"Parameter '{name}' must be an integer.")
    return parsed


def as_bool(value, default=False):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def clamp_int_range(min_val, max_val, label="value"):
    if min_val > max_val:
        raise ValueError(f"{label} minimum ({min_val}) cannot exceed maximum ({max_val}).")
    if abs(min_val) > 10**18 or abs(max_val) > 10**18:
        raise ValueError(f"{label} range must be within [-10^18, 10^18].")
    return min_val, max_val


def target_split(count):
    """Splits total count into (edge, random, large) targets."""
    if count <= 1:
        return (count, 0, 0)
    if count == 2:
        return (1, 0, 1)
    edge = max(2, round(count * 0.3))
    large = max(1, round(count * 0.25))
    if edge + large >= count:
        edge = max(1, count - 2)
        large = 1
    rand = count - edge - large
    return (edge, rand, large)


def make_collector(examples, target_count):
    seen = {normalize(ex.get("input", "")) for ex in (examples or []) if isinstance(ex, dict)}
    items = []
    warnings = []
    brute_count = 0

    def try_add(text, kind, check_brute=False):
        nonlocal brute_count
        if len(items) >= target_count:
            return False
        if not isinstance(text, str):
            text = str(text)
        if len(text) > MAX_INPUT_CHARS:
            return False
        key = normalize(text)
        if not key or key in seen:
            return False
        seen.add(key)
        flagged_brute = bool(check_brute) and brute_count < MAX_BRUTE_CHECKS and len(text) <= 4_000
        if flagged_brute:
            brute_count += 1
        items.append({"input": text, "kind": kind, "check_brute": flagged_brute})
        return True

    def finalize():
        if not items:
            raise ValueError(
                "Could not generate any unique inputs that differ from the public examples under these constraints."
            )
        if len(items) < target_count:
            warnings.append(
                f"Generated {len(items)} unique test(s) out of {target_count} requested because the constraint space is small or overlaps public examples."
            )
        summary = {
            "total": len(items),
            "edge": sum(1 for t in items if t["kind"] == "edge"),
            "random": sum(1 for t in items if t["kind"] == "random"),
            "large": sum(1 for t in items if t["kind"] == "large"),
            "bruteChecked": sum(1 for t in items if t["check_brute"]),
        }
        return {"ok": True, "inputs": items, "summary": summary, "warnings": warnings}

    return try_add, finalize, items


def fits_parity(value, parity):
    if parity == "even":
        return value % 2 == 0
    if parity == "odd":
        return value % 2 != 0
    return True


def adjust_to_parity(value, min_val, max_val, parity):
    if fits_parity(value, parity):
        return value
    if value + 1 <= max_val and fits_parity(value + 1, parity):
        return value + 1
    if value - 1 >= min_val and fits_parity(value - 1, parity):
        return value - 1
    return None


def random_int_with_parity(rng, min_val, max_val, parity):
    val = rng.randint(min_val, max_val)
    if parity == "any":
        return val
    return adjust_to_parity(val, min_val, max_val, parity)


def generate_single_int(params, count, examples, rng):
    min_val = as_int(params.get("minVal"), "minVal", 0)
    max_val = as_int(params.get("maxVal"), "maxVal", 100)
    clamp_int_range(min_val, max_val, "Value")
    parity = str(params.get("parity") or "any").lower()
    if parity not in {"any", "even", "odd"}:
        raise ValueError("parity must be 'any', 'even', or 'odd'.")
    if parity != "any" and adjust_to_parity(min_val, min_val, max_val, parity) is None:
        raise ValueError(f"No {parity} integer exists in [{min_val}, {max_val}].")

    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    candidates = [min_val, max_val, 0, 1, -1, min_val + 1, max_val - 1, (min_val + max_val) // 2]
    added_edge = 0
    for c in candidates:
        if added_edge >= edge_target:
            break
        if min_val <= c <= max_val:
            val = adjust_to_parity(c, min_val, max_val, parity)
            if val is not None:
                if try_add(str(val), "edge", check_brute=abs(val) <= DEFAULT_SMALL_INT_BOUND):
                    added_edge += 1

    # Large boundary cases near max_val / min_val
    span = max_val - min_val
    large_low = max(min_val, max_val - max(10, span // 10))
    added_large = 0
    for _ in range(large_target * 25 + 20):
        if added_large >= large_target:
            break
        if rng.random() < 0.7 or min_val >= 0:
            val = random_int_with_parity(rng, large_low, max_val, parity)
        else:
            neg_high = min(max_val, min_val + max(10, span // 10))
            val = random_int_with_parity(rng, min_val, neg_high, parity)
        if val is not None and try_add(str(val), "large", check_brute=abs(val) <= DEFAULT_SMALL_INT_BOUND):
            added_large += 1

    # Random cases (plus fill remaining slots)
    attempts = 0
    while len(items) < count and attempts < max(200, count * 60):
        attempts += 1
        val = random_int_with_parity(rng, min_val, max_val, parity)
        if val is not None:
            try_add(str(val), "random", check_brute=abs(val) <= DEFAULT_SMALL_INT_BOUND)

    # Enumerate remaining values if range is tiny
    if len(items) < count and span <= 2000:
        for val in range(min_val, max_val + 1):
            if len(items) >= count:
                break
            if fits_parity(val, parity):
                try_add(str(val), "random", check_brute=abs(val) <= DEFAULT_SMALL_INT_BOUND)

    return finalize()


def relation_ok(a, b, relation, allow_equal):
    if not allow_equal and a == b:
        return False
    if relation == "a_le_b":
        return a <= b
    if relation == "a_lt_b":
        return a < b
    if relation == "a_ge_b":
        return a >= b
    if relation == "a_gt_b":
        return a > b
    return True


def generate_two_ints(params, count, examples, rng):
    min1 = as_int(params.get("minVal"), "minVal", 0)
    max1 = as_int(params.get("maxVal"), "maxVal", 100)
    min2 = as_int(params.get("minVal2"), "minVal2", min1)
    max2 = as_int(params.get("maxVal2"), "maxVal2", max1)
    clamp_int_range(min1, max1, "First integer")
    clamp_int_range(min2, max2, "Second integer")

    sep = "\n" if str(params.get("separator") or "space").lower() in {"newline", "\n"} else " "
    allow_equal = as_bool(params.get("allowEqual"), True)
    relation = str(params.get("relation") or "any").lower()
    if relation not in {"any", "a_le_b", "a_lt_b", "a_ge_b", "a_gt_b"}:
        raise ValueError("relation must be one of: any, a_le_b, a_lt_b, a_ge_b, a_gt_b.")

    # Quick satisfiability check
    if relation == "a_lt_b" and min1 >= max2:
        raise ValueError("No pair satisfies a < b with the given ranges.")
    if relation == "a_le_b" and (min1 > max2 or (not allow_equal and min1 >= max2)):
        raise ValueError("No pair satisfies the given relation and allowEqual setting.")
    if relation == "a_gt_b" and max1 <= min2:
        raise ValueError("No pair satisfies a > b with the given ranges.")
    if relation == "a_ge_b" and (max1 < min2 or (not allow_equal and max1 <= min2)):
        raise ValueError("No pair satisfies the given relation and allowEqual setting.")
    if not allow_equal and min1 == max1 == min2 == max2:
        raise ValueError("No distinct pair exists when both ranges contain only one identical value.")

    def fmt(a, b):
        return f"{a}{sep}{b}"

    def is_small(a, b):
        return abs(a) <= DEFAULT_SMALL_INT_BOUND and abs(b) <= DEFAULT_SMALL_INT_BOUND

    def sample_pair(lo1, hi1, lo2, hi2):
        for _ in range(100):
            a = rng.randint(lo1, hi1)
            b = rng.randint(lo2, hi2)
            if relation_ok(a, b, relation, allow_equal):
                return a, b
        # Deterministic repair attempt
        a = lo1 if relation in {"a_lt_b", "a_le_b"} else hi1
        b = hi2 if relation in {"a_lt_b", "a_le_b"} else lo2
        if relation_ok(a, b, relation, allow_equal):
            return a, b
        return None

    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    edge_pairs = [
        (min1, min2),
        (max1, max2),
        (min1, max2),
        (max1, min2),
        (min1, min1),
        (max2, max2),
        (0, 0),
        (1, 0),
        (0, 1),
        (min1, min1 + 1),
        (max1 - 1, max2),
    ]
    added_edge = 0
    for a, b in edge_pairs:
        if added_edge >= edge_target:
            break
        if min1 <= a <= max1 and min2 <= b <= max2 and relation_ok(a, b, relation, allow_equal):
            if try_add(fmt(a, b), "edge", check_brute=is_small(a, b)):
                added_edge += 1

    span1 = max1 - min1
    span2 = max2 - min2
    large_lo1 = max(min1, max1 - max(10, span1 // 10))
    large_lo2 = max(min2, max2 - max(10, span2 // 10))
    added_large = 0
    for _ in range(large_target * 30 + 30):
        if added_large >= large_target:
            break
        pair = sample_pair(large_lo1, max1, large_lo2, max2) or sample_pair(min1, max1, min2, max2)
        if pair and try_add(fmt(*pair), "large", check_brute=is_small(*pair)):
            added_large += 1

    attempts = 0
    while len(items) < count and attempts < max(300, count * 80):
        attempts += 1
        pair = sample_pair(min1, max1, min2, max2)
        if pair:
            try_add(fmt(*pair), "random", check_brute=is_small(*pair))

    if len(items) < count and (span1 + 1) * (span2 + 1) <= 2500:
        for a in range(min1, max1 + 1):
            for b in range(min2, max2 + 1):
                if len(items) >= count:
                    break
                if relation_ok(a, b, relation, allow_equal):
                    try_add(fmt(a, b), "random", check_brute=is_small(a, b))

    return finalize()


def build_int_sequence(n, min_val, max_val, allow_duplicates, sorted_mode, rng, pattern="random"):
    if not allow_duplicates:
        if max_val - min_val + 1 < n:
            raise ValueError(
                f"Cannot generate {n} unique integers in [{min_val}, {max_val}] (only {max_val - min_val + 1} values available)."
            )
    if pattern == "all_min" and allow_duplicates:
        arr = [min_val] * n
    elif pattern == "all_max" and allow_duplicates:
        arr = [max_val] * n
    elif pattern == "alternating" and allow_duplicates:
        arr = [min_val if i % 2 == 0 else max_val for i in range(n)]
    elif pattern == "ascending_step":
        if not allow_duplicates:
            arr = sorted(rng.sample(range(min_val, max_val + 1), n))
        else:
            arr = sorted(rng.randint(min_val, max_val) for _ in range(n))
    elif pattern == "descending_step":
        if not allow_duplicates:
            arr = sorted(rng.sample(range(min_val, max_val + 1), n), reverse=True)
        else:
            arr = sorted((rng.randint(min_val, max_val) for _ in range(n)), reverse=True)
    else:
        if allow_duplicates:
            arr = [rng.randint(min_val, max_val) for _ in range(n)]
        else:
            arr = rng.sample(range(min_val, max_val + 1), n)

    if sorted_mode == "asc":
        arr.sort()
    elif sorted_mode == "desc":
        arr.sort(reverse=True)
    return arr


def format_sequence(arr, include_n, sep):
    body = sep.join(str(x) for x in arr)
    return f"{len(arr)}\n{body}" if include_n else body


def generate_int_array_common(params, count, examples, rng, default_include_n):
    min_n = as_int(params.get("minLen", params.get("minN")), "minLen", 1)
    max_n = as_int(params.get("maxLen", params.get("maxN")), "maxLen", 10)
    if min_n < 1 or max_n < min_n:
        raise ValueError("Length bounds must satisfy 1 <= minLen <= maxLen.")
    if max_n > MAX_ARRAY_LEN:
        raise ValueError(f"maxLen cannot exceed {MAX_ARRAY_LEN}.")

    min_val = as_int(params.get("minVal"), "minVal", 0)
    max_val = as_int(params.get("maxVal"), "maxVal", 100)
    clamp_int_range(min_val, max_val, "Element")

    allow_duplicates = as_bool(params.get("allowDuplicates"), True)
    if not allow_duplicates and (max_val - min_val + 1) < max_n:
        raise ValueError(
            f"allowDuplicates is false, so value range size ({max_val - min_val + 1}) must be at least maxLen ({max_n})."
        )

    sorted_mode = str(params.get("sorted") or "none").lower()
    if sorted_mode not in {"none", "asc", "desc"}:
        raise ValueError("sorted must be 'none', 'asc', or 'desc'.")

    include_n = as_bool(params.get("includeLength", params.get("includeN")), default_include_n)
    sep = "\n" if str(params.get("separator") or "space").lower() in {"newline", "\n"} else " "
    small_n_cap = min(max_n, max(1, as_int(params.get("smallMaxLen"), "smallMaxLen", 15)))

    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    # Edge patterns
    edge_specs = [
        (min_n, "all_min" if allow_duplicates else "ascending_step"),
        (min_n, "all_max" if allow_duplicates else "descending_step"),
        (min(max_n, max(min_n, 2)), "alternating" if allow_duplicates else "ascending_step"),
        (min(max_n, max(min_n, 5)), "ascending_step"),
        (min(max_n, max(min_n, 5)), "descending_step"),
        (min(max_n, max(min_n, 1)), "random"),
    ]
    added_edge = 0
    for n, pat in edge_specs:
        if added_edge >= edge_target:
            break
        arr = build_int_sequence(n, min_val, max_val, allow_duplicates, sorted_mode, rng, pattern=pat)
        text = format_sequence(arr, include_n, sep)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "edge", check_brute=n <= small_n_cap):
            added_edge += 1

    # Large stress cases
    added_large = 0
    for _ in range(large_target * 20 + 15):
        if added_large >= large_target:
            break
        low_large = max(min_n, max_n - max(1, max_n // 10))
        n = rng.randint(low_large, max_n)
        arr = build_int_sequence(n, min_val, max_val, allow_duplicates, sorted_mode, rng, pattern="random")
        text = format_sequence(arr, include_n, sep)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "large", check_brute=n <= small_n_cap and max(abs(min_val), abs(max_val)) <= 10**6):
            added_large += 1

    # Random cases (ensure a good portion are small for brute-force verification)
    attempts = 0
    while len(items) < count and attempts < max(300, count * 60):
        attempts += 1
        if attempts % 2 == 1 and min_n <= small_n_cap:
            n = rng.randint(min_n, small_n_cap)
        else:
            n = rng.randint(min_n, max_n)
        arr = build_int_sequence(n, min_val, max_val, allow_duplicates, sorted_mode, rng, pattern="random")
        text = format_sequence(arr, include_n, sep)
        if len(text) <= AUTO_SAFE_CHARS:
            try_add(text, "random", check_brute=n <= small_n_cap)

    return finalize()


def resolve_alphabet(params):
    charset = str(params.get("charset") or "lowercase").lower()
    if charset == "lowercase":
        return "abcdefghijklmnopqrstuvwxyz"
    if charset == "uppercase":
        return "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    if charset == "alpha":
        return "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    if charset == "digits":
        return "0123456789"
    if charset == "alphanumeric":
        return "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    if charset == "binary":
        return "01"
    if charset == "custom":
        chars = "".join(dict.fromkeys(str(params.get("customChars") or "")))
        if not chars or any(ch in "\r\n" for ch in chars):
            raise ValueError("customChars must be non-empty and cannot contain newlines.")
        return chars
    raise ValueError("Invalid charset.")


def build_string(n, alphabet, allow_duplicates, palindrome, rng, pattern="random"):
    if not allow_duplicates and n > len(alphabet):
        raise ValueError(f"Cannot build a string of length {n} without duplicates using {len(alphabet)} character(s).")
    if palindrome:
        if not allow_duplicates and n > len(alphabet) * 2:
            raise ValueError("Cannot build palindrome without duplicates for the requested length.")
        half = (n + 1) // 2
        if pattern == "single":
            left = alphabet[0] * half
        elif pattern == "alternating" and len(alphabet) >= 2:
            left = "".join(alphabet[i % 2] for i in range(half))
        else:
            left = "".join(rng.choice(alphabet) for _ in range(half))
        right = left[:-1][::-1] if n % 2 == 1 else left[::-1]
        return left + right

    if pattern == "single" and allow_duplicates:
        return alphabet[0] * n
    if pattern == "last_single" and allow_duplicates:
        return alphabet[-1] * n
    if pattern == "alternating" and allow_duplicates and len(alphabet) >= 2:
        return "".join(alphabet[i % 2] for i in range(n))
    if not allow_duplicates:
        return "".join(rng.sample(list(alphabet), n))
    return "".join(rng.choice(alphabet) for _ in range(n))


def generate_string(params, count, examples, rng):
    min_len = as_int(params.get("minLen"), "minLen", 1)
    max_len = as_int(params.get("maxLen"), "maxLen", 20)
    if min_len < 1 or max_len < min_len:
        raise ValueError("Length bounds must satisfy 1 <= minLen <= maxLen.")
    if max_len > MAX_STRING_LEN:
        raise ValueError(f"maxLen cannot exceed {MAX_STRING_LEN}.")

    alphabet = resolve_alphabet(params)
    allow_duplicates = as_bool(params.get("allowDuplicates"), True)
    palindrome = as_bool(params.get("palindrome"), False)
    include_len = as_bool(params.get("includeLength", params.get("includeN")), False)
    if not allow_duplicates and max_len > len(alphabet) and not palindrome:
        raise ValueError(
            f"allowDuplicates is false, so alphabet size ({len(alphabet)}) must be at least maxLen ({max_len})."
        )

    small_cap = min(max_len, max(1, as_int(params.get("smallMaxLen"), "smallMaxLen", 20)))
    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    def fmt(s):
        return f"{len(s)}\n{s}" if include_len else s

    edge_specs = [
        (min_len, "single"),
        (min_len, "last_single"),
        (min(max_len, max(min_len, 2)), "alternating"),
        (min(max_len, max(min_len, 4)), "random"),
        (min(max_len, max(min_len, 1)), "random"),
    ]
    added_edge = 0
    for n, pat in edge_specs:
        if added_edge >= edge_target:
            break
        s = build_string(n, alphabet, allow_duplicates, palindrome, rng, pattern=pat)
        if try_add(fmt(s), "edge", check_brute=n <= small_cap):
            added_edge += 1

    added_large = 0
    for _ in range(large_target * 20 + 15):
        if added_large >= large_target:
            break
        low_large = max(min_len, max_len - max(1, max_len // 10))
        n = rng.randint(low_large, max_len)
        s = build_string(n, alphabet, allow_duplicates, palindrome, rng, pattern="random")
        text = fmt(s)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "large", check_brute=n <= small_cap):
            added_large += 1

    attempts = 0
    while len(items) < count and attempts < max(300, count * 60):
        attempts += 1
        n = rng.randint(min_len, small_cap) if attempts % 2 == 1 and min_len <= small_cap else rng.randint(min_len, max_len)
        s = build_string(n, alphabet, allow_duplicates, palindrome, rng, pattern="random")
        text = fmt(s)
        if len(text) <= AUTO_SAFE_CHARS:
            try_add(text, "random", check_brute=n <= small_cap)

    return finalize()


def build_matrix(rows, cols, min_val, max_val, allow_duplicates, rng, pattern="random"):
    total = rows * cols
    if not allow_duplicates and (max_val - min_val + 1) < total:
        raise ValueError(f"Cannot fill {rows}x{cols} matrix with unique values from [{min_val}, {max_val}].")
    if pattern == "all_min" and allow_duplicates:
        flat = [min_val] * total
    elif pattern == "all_max" and allow_duplicates:
        flat = [max_val] * total
    elif pattern == "checker" and allow_duplicates:
        flat = [min_val if ((i // cols) + (i % cols)) % 2 == 0 else max_val for i in range(total)]
    elif allow_duplicates:
        flat = [rng.randint(min_val, max_val) for _ in range(total)]
    else:
        flat = rng.sample(range(min_val, max_val + 1), total)
    return [flat[r * cols:(r + 1) * cols] for r in range(rows)]


def format_matrix(mat, include_dims):
    rows = len(mat)
    cols = len(mat[0]) if rows else 0
    body = "\n".join(" ".join(str(x) for x in row) for row in mat)
    return f"{rows} {cols}\n{body}" if include_dims else body


def generate_matrix(params, count, examples, rng):
    min_r = as_int(params.get("minRows"), "minRows", 1)
    max_r = as_int(params.get("maxRows"), "maxRows", 4)
    min_c = as_int(params.get("minCols"), "minCols", 1)
    max_c = as_int(params.get("maxCols"), "maxCols", 4)
    square_only = as_bool(params.get("squareOnly"), False)
    if square_only:
        min_c, max_c = min_r, max_r
    if min_r < 1 or max_r < min_r or min_c < 1 or max_c < min_c:
        raise ValueError("Matrix dimensions must satisfy 1 <= min <= max.")
    if max_r * max_c > MAX_GRID_CELLS:
        raise ValueError(f"maxRows * maxCols cannot exceed {MAX_GRID_CELLS}.")

    min_val = as_int(params.get("minVal"), "minVal", 0)
    max_val = as_int(params.get("maxVal"), "maxVal", 9)
    clamp_int_range(min_val, max_val, "Cell")
    allow_duplicates = as_bool(params.get("allowDuplicates"), True)
    include_dims = as_bool(params.get("includeDims"), True)
    if not allow_duplicates and (max_val - min_val + 1) < max_r * max_c:
        raise ValueError("allowDuplicates is false and range is smaller than maxRows * maxCols.")

    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    def pick_dims(low_r, high_r, low_c, high_c):
        r = rng.randint(low_r, high_r)
        c = r if square_only else rng.randint(low_c, high_c)
        return r, c

    edge_specs = [
        (min_r, min_c, "all_min" if allow_duplicates else "random"),
        (min_r, min_c, "all_max" if allow_duplicates else "random"),
        (min(max_r, max(min_r, 2)), min(max_c, max(min_c, 2)), "checker" if allow_duplicates else "random"),
        (min_r, max_c if not square_only else min_r, "random"),
    ]
    added_edge = 0
    for r, c, pat in edge_specs:
        if added_edge >= edge_target:
            break
        mat = build_matrix(r, c, min_val, max_val, allow_duplicates, rng, pattern=pat)
        text = format_matrix(mat, include_dims)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "edge", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE):
            added_edge += 1

    added_large = 0
    for _ in range(large_target * 20 + 15):
        if added_large >= large_target:
            break
        r, c = pick_dims(max(min_r, max_r - 1), max_r, max(min_c, max_c - 1), max_c)
        mat = build_matrix(r, c, min_val, max_val, allow_duplicates, rng, pattern="random")
        text = format_matrix(mat, include_dims)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "large", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE):
            added_large += 1

    attempts = 0
    while len(items) < count and attempts < max(300, count * 60):
        attempts += 1
        r, c = pick_dims(min_r, max_r, min_c, max_c)
        mat = build_matrix(r, c, min_val, max_val, allow_duplicates, rng, pattern="random")
        text = format_matrix(mat, include_dims)
        if len(text) <= AUTO_SAFE_CHARS:
            try_add(text, "random", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE)

    return finalize()


def build_grid(rows, cols, symbols, ensure_start_end, start_char, end_char, rng, pattern="random"):
    if pattern == "open":
        grid = [[symbols[0] for _ in range(cols)] for _ in range(rows)]
    elif pattern == "blocked" and len(symbols) >= 2:
        grid = [[symbols[1] for _ in range(cols)] for _ in range(rows)]
    elif pattern == "checker" and len(symbols) >= 2:
        grid = [[symbols[(r + c) % 2] for c in range(cols)] for r in range(rows)]
    else:
        grid = [[rng.choice(symbols) for _ in range(cols)] for r in range(rows)]

    if ensure_start_end:
        if rows * cols < 2:
            raise ValueError("ensureStartEnd requires grid size of at least 2 cells.")
        grid[0][0] = start_char
        grid[rows - 1][cols - 1] = end_char
    return grid


def format_grid(grid, include_dims, space_separated):
    rows = len(grid)
    cols = len(grid[0]) if rows else 0
    joiner = " " if space_separated else ""
    body = "\n".join(joiner.join(row) for row in grid)
    return f"{rows} {cols}\n{body}" if include_dims else body


def generate_grid(params, count, examples, rng):
    min_r = as_int(params.get("minRows"), "minRows", 2)
    max_r = as_int(params.get("maxRows"), "maxRows", 6)
    min_c = as_int(params.get("minCols"), "minCols", 2)
    max_c = as_int(params.get("maxCols"), "maxCols", 6)
    square_only = as_bool(params.get("squareOnly"), False)
    if square_only:
        min_c, max_c = min_r, max_r
    if min_r < 1 or max_r < min_r or min_c < 1 or max_c < min_c:
        raise ValueError("Grid dimensions must satisfy 1 <= min <= max.")
    if max_r * max_c > MAX_GRID_CELLS:
        raise ValueError(f"maxRows * maxCols cannot exceed {MAX_GRID_CELLS}.")

    symbols = "".join(dict.fromkeys(str(params.get("symbols") or ".#")))
    if not symbols or any(ch in "\r\n " for ch in symbols):
        raise ValueError("symbols must be non-empty without spaces or newlines.")
    include_dims = as_bool(params.get("includeDims"), True)
    space_separated = as_bool(params.get("spaceSeparated"), False)
    ensure_start_end = as_bool(params.get("ensureStartEnd"), False)
    start_char = (str(params.get("startChar") or "S"))[0]
    end_char = (str(params.get("endChar") or "E"))[0]
    if ensure_start_end and min_r * min_c < 2:
        raise ValueError("ensureStartEnd requires minRows * minCols >= 2.")

    try_add, finalize, items = make_collector(examples, count)
    edge_target, _, large_target = target_split(count)

    def pick_dims(low_r, high_r, low_c, high_c):
        r = rng.randint(low_r, high_r)
        c = r if square_only else rng.randint(low_c, high_c)
        return r, c

    edge_specs = [
        (min_r, min_c, "open"),
        (min_r, min_c, "blocked"),
        (min(max_r, max(min_r, 3)), min(max_c, max(min_c, 3)), "checker"),
        (min_r, max_c if not square_only else min_r, "open"),
    ]
    added_edge = 0
    for r, c, pat in edge_specs:
        if added_edge >= edge_target:
            break
        g = build_grid(r, c, symbols, ensure_start_end, start_char, end_char, rng, pattern=pat)
        text = format_grid(g, include_dims, space_separated)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "edge", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE):
            added_edge += 1

    added_large = 0
    for _ in range(large_target * 20 + 15):
        if added_large >= large_target:
            break
        r, c = pick_dims(max(min_r, max_r - 1), max_r, max(min_c, max_c - 1), max_c)
        g = build_grid(r, c, symbols, ensure_start_end, start_char, end_char, rng, pattern="random")
        text = format_grid(g, include_dims, space_separated)
        if len(text) <= AUTO_SAFE_CHARS and try_add(text, "large", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE):
            added_large += 1

    attempts = 0
    while len(items) < count and attempts < max(300, count * 60):
        attempts += 1
        r, c = pick_dims(min_r, max_r, min_c, max_c)
        g = build_grid(r, c, symbols, ensure_start_end, start_char, end_char, rng, pattern="random")
        text = format_grid(g, include_dims, space_separated)
        if len(text) <= AUTO_SAFE_CHARS:
            try_add(text, "random", check_brute=r * c <= MAX_BRUTE_CHECK_SIZE)

    return finalize()


def generate_custom(payload, examples):
    raw_inputs = payload.get("customInputs")
    if not isinstance(raw_inputs, list) or len(raw_inputs) == 0:
        raise ValueError("Provide at least one custom input.")
    if len(raw_inputs) > MAX_COUNT:
        raise ValueError(f"Maximum {MAX_COUNT} custom inputs are allowed.")

    seen = {normalize(ex.get("input", "")) for ex in (examples or []) if isinstance(ex, dict)}
    items = []
    warnings = []
    brute_count = 0
    for idx, entry in enumerate(raw_inputs):
        if not isinstance(entry, str):
            raise ValueError(f"Custom input #{idx + 1} must be text.")
        if len(entry) > MAX_INPUT_CHARS:
            raise ValueError(f"Custom input #{idx + 1} exceeds {MAX_INPUT_CHARS} characters.")
        key = normalize(entry)
        if not key:
            warnings.append(f"Skipped empty custom input #{idx + 1}.")
            continue
        if key in seen:
            warnings.append(f"Skipped duplicate or public-example custom input #{idx + 1}.")
            continue
        seen.add(key)
        kind = "large" if len(entry) > 500 else "edge"
        check_brute = kind != "large" and brute_count < MAX_BRUTE_CHECKS
        if check_brute:
            brute_count += 1
        items.append({"input": entry, "kind": kind, "check_brute": check_brute})

    if not items:
        raise ValueError("No valid unique custom inputs remained (empty, duplicated, or matching public examples).")

    return {
        "ok": True,
        "inputs": items,
        "summary": {
            "total": len(items),
            "edge": sum(1 for t in items if t["kind"] == "edge"),
            "random": 0,
            "large": sum(1 for t in items if t["kind"] == "large"),
            "bruteChecked": sum(1 for t in items if t["check_brute"]),
        },
        "warnings": warnings,
    }


def generate(payload):
    gen_type = str(payload.get("generatorType") or "").strip().lower()
    if gen_type not in SUPPORTED_TYPES:
        raise ValueError(f"Unsupported generatorType: {gen_type}")
    examples = payload.get("examples") or []
    if gen_type == "custom":
        return generate_custom(payload, examples)

    count = as_int(payload.get("count"), "count", 10)
    if count < 1 or count > MAX_COUNT:
        raise ValueError(f"Test count must be between 1 and {MAX_COUNT}.")

    params = payload.get("params") or {}
    if not isinstance(params, dict):
        raise ValueError("params must be an object.")
    seed = payload.get("seed")
    rng = random.Random(as_int(seed, "seed")) if seed is not None else random.Random()

    if gen_type == "single_int":
        return generate_single_int(params, count, examples, rng)
    if gen_type == "two_ints":
        return generate_two_ints(params, count, examples, rng)
    if gen_type == "multiple_ints":
        return generate_int_array_common(params, count, examples, rng, default_include_n=False)
    if gen_type == "int_array":
        return generate_int_array_common(params, count, examples, rng, default_include_n=True)
    if gen_type == "string":
        return generate_string(params, count, examples, rng)
    if gen_type == "matrix":
        return generate_matrix(params, count, examples, rng)
    if gen_type == "grid":
        return generate_grid(params, count, examples, rng)
    raise ValueError(f"Unsupported generatorType: {gen_type}")


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        result = generate(payload)
    except Exception as exc:
        result = {"ok": False, "error": str(exc)}
    print(RESULT_PREFIX + json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()

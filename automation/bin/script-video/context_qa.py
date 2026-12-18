"""Check each original sentence independently when synthesis uses adjacent context."""
import re

def measure_context(heard, parts, error_rate):
    if not parts:
        return []
    if len(parts) != 2 or any(not isinstance(p, str) or len(p.split()) < 2 for p in parts):
        raise ValueError('Context QA requires exactly two original sentences')
    first_words = parts[1].split()[:2]
    anchor = r'\b' + r'\W+'.join(re.escape(w) for w in first_words) + r'\b'
    matches = list(re.finditer(anchor, heard, re.I))
    if len(matches) != 1:
        return [{'error_rate': 1.0, 'error': 'Missing or ambiguous actual ASR boundary'}]
    cut = matches[0].start()
    actual = [heard[:cut].strip(), heard[cut:].strip()]
    return [{'expected': expected, 'heard': text, 'error_rate': error_rate(expected, text)} for expected, text in zip(parts, actual)]

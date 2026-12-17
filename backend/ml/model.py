"""Load the trained model and score one order."""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from decision import reasons as reasons_mod

from .features import FEATURES, vector

MODEL_PATH = Path(__file__).resolve().parent / "model.joblib"


@dataclass
class Score:
    p_return: float
    reasons: list[dict]
    model_version: str


@lru_cache(maxsize=1)
def load() -> dict:
    """Bundle written by train.py: {pipeline, features, version}."""
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"{MODEL_PATH} is missing. Run: python -m ml.train")
    import joblib  # lazy: Django can boot (migrate, checks) before the ML packages are installed

    bundle = joblib.load(MODEL_PATH)
    if bundle["features"] != FEATURES:
        raise RuntimeError("model.joblib was trained on a different feature list. Run: python -m ml.train")
    return bundle


def predict(features: dict) -> Score:
    import numpy as np

    bundle = load()
    pipe = bundle["pipeline"]
    x = np.array([vector(features)])
    p = float(pipe.predict_proba(x)[0, 1])

    scaler, clf = pipe.named_steps["scale"], pipe.named_steps["clf"]
    z = scaler.transform(x)[0]
    contributions = {name: float(c * v) for name, c, v in zip(FEATURES, clf.coef_[0], z)}
    return Score(
        p_return=round(p, 4),
        reasons=reasons_mod.build(contributions, features),
        model_version=bundle["version"],
    )

"""Rebuild the shipped preset using the bundled, build-only FFX Builder generator.
Upstream: GuyMicciche/AfterEffects-FFX-Builder, ae_ffx.py SHA-256 below.
Normal npm builds use the checked-in preset and need no Python dependency.
"""
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch
import sys
import uuid
sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor/ffx-builder"))
import ae_ffx

assert sha256(Path(ae_ffx.__file__).read_bytes()).hexdigest() == "d579564a80c95aef695561fa38facebac12c7bbe7a489f95d53a28145bdfc7b7"
def slider(name, default, maximum, visible_max, precision):
    return dict(type="slider", name=name, default_value=default, valid_min=0,
                valid_max=maximum, slider_min=0, slider_max=visible_max, precision=precision)
def switch(name, enabled):
    return dict(type="checkbox", name=name, label="On", default_value=enabled)
controls = [
    switch("Enable In", True), switch("Enable Out", True),
    slider("In seconds", 2, 10800, 10, 3), slider("Out seconds", 2, 10800, 10, 3),
    slider("Ease (%)", 100, 100, 100, 0), switch("Motion", False),
    dict(type="dropdown", name="Side", content="Bottom|Top|Left|Right", default_value=1),
    slider("Travel (px)", 24, 32000, 1000, 1),
]
# Pin the four-character schema suffix so saved projects can identify the effect.
with patch.object(ae_ffx.uuid, "uuid4", return_value=uuid.UUID(int=0x15000000000000000000000000000000)):
    preset = ae_ffx.FFXGenerator("Auto Fader", "Pseudo/NasaatAF", controls)
assert preset.match_name == "Pseudo/NasaatAF-1500"
(Path(__file__).resolve().parents[1]/"panel/presets/Auto-Fader.ffx").write_bytes(preset.ffx_data)

# One stable control instance serves both native text animators on a layer.
text_controls = []
for phase in ("In", "Out"):
    text_controls.extend([
        slider(phase + " travel (px)", 24, 32000, 1000, 1),
        dict(type="dropdown", name=phase + " side", content="Bottom|Top|Left|Right", default_value=1),
        slider(phase + " stagger (%)", 10, 100, 100, 0),
    ])
with patch.object(ae_ffx.uuid, "uuid4", return_value=uuid.UUID(int=0x16000000000000000000000000000000)):
    text_preset = ae_ffx.FFXGenerator("Text Motion", "Pseudo/NasaatTM", text_controls)
assert text_preset.match_name == "Pseudo/NasaatTM-1600"
(Path(__file__).resolve().parents[1]/"panel/presets/Text-Motion.ffx").write_bytes(text_preset.ffx_data)

# Unified non-text Layer Motion control with independent In/Out sides and travel.
layer_controls = [
    switch("Enable In", True), switch("Enable Out", True),
    slider("In seconds", 2, 10800, 10, 3), slider("Out seconds", 2, 10800, 10, 3),
    slider("Ease (%)", 100, 100, 100, 0), switch("Motion", True),
    dict(type="dropdown", name="In side", content="Bottom|Top|Left|Right", default_value=3),
    dict(type="dropdown", name="Out side", content="Bottom|Top|Left|Right", default_value=4),
    slider("In travel (px)", 24, 32000, 1000, 1),
    slider("Out travel (px)", 24, 32000, 1000, 1),
]
with patch.object(ae_ffx.uuid, "uuid4", return_value=uuid.UUID(int=0x16000000000000000000000000000000)):
    layer_preset = ae_ffx.FFXGenerator("Layer Motion", "Pseudo/NasaatAF", layer_controls)
assert layer_preset.match_name == "Pseudo/NasaatAF-1600"
(Path(__file__).resolve().parents[1]/"panel/presets/Layer-Motion.ffx").write_bytes(layer_preset.ffx_data)

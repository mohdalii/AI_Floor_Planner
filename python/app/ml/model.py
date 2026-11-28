"""
RoomGeometryV4 - the room geometry model.

A small transformer encoder: each room is a token (room type embedding +
index-within-type embedding + the plan's global features), and the
decoder predicts its box (cx, cy, w, h) in the normalised plan space.
Trained on the ResPlan dataset by python/app/training/26_train_geometry_v4.py.
"""

from pathlib import Path

import torch
import torch.nn as nn

ROOT = Path(__file__).resolve().parents[3]
MODEL_PATH = ROOT / "python" / "app" / "models" / "room_geometry_v4.pt"

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

ROOM_TYPES = ["bedroom", "bathroom", "kitchen", "living", "balcony", "storage", "stair", "front_door"]
NUM_ROOM_TYPES = len(ROOM_TYPES)
MAX_ROOM_INDEX = 10

ROOM_COLORS = {
    "bedroom": "#8ecae6",
    "bathroom": "#adb5bd",
    "kitchen": "#ffb703",
    "living": "#90be6d",
    "balcony": "#f4a261",
    "storage": "#cdb4db",
    "stair": "#e76f51",
    "front_door": "#264653",
}


class RoomGeometryV4(nn.Module):

    def __init__(self):
        super().__init__()

        self.global_encoder = nn.Sequential(
            nn.Linear(9, 128),
            nn.ReLU(),
            nn.Linear(128, 128),
            nn.ReLU(),
        )

        self.room_embedding = nn.Embedding(NUM_ROOM_TYPES, 32)
        self.index_embedding = nn.Embedding(MAX_ROOM_INDEX, 16)
        self.input_projection = nn.Linear(128 + 32 + 16, 128)

        encoder_layer = nn.TransformerEncoderLayer(
            d_model=128,
            nhead=4,
            dim_feedforward=256,
            dropout=0.1,
            batch_first=True,
            activation="gelu",
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=3, enable_nested_tensor=False)

        self.decoder = nn.Sequential(
            nn.Linear(128, 128),
            nn.ReLU(),
            nn.Linear(128, 64),
            nn.ReLU(),
            nn.Linear(64, 4),
            nn.Sigmoid(),
        )

    def forward(self, global_x, room_types, room_indices, padding_mask):
        global_features = self.global_encoder(global_x)
        global_features = global_features.unsqueeze(1).expand(-1, room_types.shape[1], -1)

        room_features = self.room_embedding(room_types)
        index_features = self.index_embedding(room_indices)

        combined = torch.cat([global_features, room_features, index_features], dim=-1)
        tokens = self.input_projection(combined)
        tokens = self.transformer(tokens, src_key_padding_mask=padding_mask)
        return self.decoder(tokens)


_MODEL = None


def load_model(path=MODEL_PATH):
    global _MODEL
    if _MODEL is not None:
        return _MODEL
    if not Path(path).exists():
        raise FileNotFoundError(
            f"Model checkpoint not found at {path}. Train it with "
            "python/app/training/26_train_geometry_v4.py."
        )
    model = RoomGeometryV4().to(DEVICE)
    checkpoint = torch.load(path, map_location=DEVICE, weights_only=False)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()
    _MODEL = model
    return model

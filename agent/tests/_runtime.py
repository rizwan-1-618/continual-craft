"""Put the policy modules in agent/ on the import path. Import this first."""
import sys
from pathlib import Path

agent = Path(__file__).resolve().parent.parent
for folder in (agent / 'studies', agent):
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))

"""Install the official ONNX feature models required by the Hey Chef detector."""

from pathlib import Path
from tempfile import NamedTemporaryFile

import httpx
from openwakeword import FEATURE_MODELS


def main() -> None:
    with httpx.Client(follow_redirects=True, timeout=30) as client:
        for spec in FEATURE_MODELS.values():
            destination = Path(spec["model_path"]).with_suffix(".onnx")
            if destination.is_file() and destination.stat().st_size:
                continue
            url = spec["download_url"].removesuffix(".tflite") + ".onnx"
            response = client.get(url)
            response.raise_for_status()
            if not response.content:
                raise RuntimeError(f"Empty model download: {destination.name}")
            destination.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=destination.parent, delete=False) as temp:
                path = Path(temp.name)
                try:
                    temp.write(response.content)
                    temp.close()
                    path.replace(destination)
                finally:
                    path.unlink(missing_ok=True)
            print(f"Installed {destination.name}")


if __name__ == "__main__":
    main()

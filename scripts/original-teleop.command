#!/bin/bash
set -e
cd "$(dirname "$0")/.."
exec "$PWD/.venv/bin/python" console/original_teleop.py

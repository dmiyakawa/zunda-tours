#!/bin/bash
# 譜面を Synthesizer V で開く（WSL から）。使い方: open_svp.sh 譜面名（書き出しフォルダの中）
cd /mnt/c && powershell.exe -NoProfile -Command "Start-Process 'C:\Program Files\Synthesizer V Studio 2 Pro\synthv-studio.exe' -ArgumentList ('\"' + [Environment]::GetFolderPath('MyDocuments') + '\zunda-rescue-song\\$1\"')"

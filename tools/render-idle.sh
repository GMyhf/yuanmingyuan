#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if (( $# == 0 )); then
  echo 'Usage: bash tools/render-idle.sh 1 8 12 ...' >&2
  exit 2
fi
declare -A seen=()
for shot in "$@"; do
  if ! [[ $shot =~ ^([1-9]|1[0-9]|20)$ ]] || [[ -n ${seen[$shot]:-} ]]; then
    echo "Invalid or repeated shot: $shot" >&2
    exit 2
  fi
  seen[$shot]=1
done
export VK_ICD_FILENAMES=${VK_ICD_FILENAMES:-/usr/share/vulkan/icd.d/nvidia_icd.json}
export MESA_VK_DEVICE_SELECT_FORCE_DEFAULT_DEVICE=1
test -r "$VK_ICD_FILENAMES"
test -r /usr/share/vulkan/implicit_layer.d/VkLayer_MESA_device_select.json
mapfile -t cards < <(nvidia-smi --query-gpu=pci.bus_id,memory.used,utilization.gpu --format=csv,noheader,nounits |
  awk -F ', *' '$2 ~ /^[0-9]+$/ && $2 < 256 && $3 == "0" {print tolower(substr($1,5))}')
count=${#cards[@]}
if (( count == 0 )); then echo 'No idle GPU' >&2; exit 1; fi
if (( count > $# )); then count=$#; fi
groups=()
index=0
for shot in "$@"; do
  slot=$((index % count))
  groups[slot]=${groups[slot]:+${groups[slot]},}$shot
  index=$((index+1))
done
mkdir -p out/4k
workers=()
for slot in "${!groups[@]}"; do
  bus=${cards[slot]}
  echo "GPU $bus → ${groups[slot]}"
  DRI_PRIME="pci-${bus//[:.]/_}" node tools/render.mjs --shot "${groups[slot]}" \
    --quality high --w 3840 --h 2160 --spp 16 --out out/4k --nocompare >"out/4k/$bus.log" 2>&1 &
  workers+=("$!")
done
status=0
for worker in "${workers[@]}"; do wait "$worker" || status=1; done
exit "$status"

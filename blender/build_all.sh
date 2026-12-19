#!/usr/bin/env bash
# 로비 마을 + 코스를 Blender 로 다시 만들고 게임용으로 압축합니다. (snowdash-ui 폴더에서 실행)
#   BLENDER="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" bash blender/build_all.sh
#   또는 Blender 를 파이썬 모듈로:  pip install bpy==5.3.1 후  BLENDER_PY=python3 bash blender/build_all.sh
# 필요: Blender 5.3(또는 bpy 5.3), Node.js(트랙 데이터 펼치기 + 압축), Python3 + numpy/Pillow(텍스처 생성).
# 텍스처: assets/textures/src/*.png 가 없으면 tools/gen_textures.py 로 만들고, KTX2(품질별 1024/512/256)로 압축합니다.
set -e
BLENDER="${BLENDER:-blender}"
run() {   # run <script> [args...]
  if [ -n "$BLENDER_PY" ]; then "$BLENDER_PY" "$@"; else "$BLENDER" -b -P "$1" -- "${@:2}"; fi
}
if [ ! -f assets/textures/src/snow_albedo.png ]; then python3 tools/gen_textures.py; fi
if [ ! -f assets/textures/512/snow_albedo.ktx2 ] || [ "$1" = "--textures" ]; then
  (cd tools && npm install --silent && node encode_textures.mjs) || echo "KTX2 압축 생략(게임은 텍스처 없이도 동작)"
fi
node blender/export_course_input.mjs
run blender/build_lobby.py --no-render
run blender/build_course.py
for f in models/lobby_village.glb models/course_northpia.glb; do
  npx -y @gltf-transform/cli@4 instance "$f" "$f.tmp.glb" --min 5 && \
  npx -y @gltf-transform/cli@4 meshopt "$f.tmp.glb" "$f" && rm -f "$f.tmp.glb" || echo "압축 생략: $f"
done
ls -la models

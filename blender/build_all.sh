#!/usr/bin/env bash
# 로비 마을 + 코스를 Blender 로 다시 만들고 게임용으로 압축합니다. (snowdash-ui 폴더에서 실행)
#   BLENDER="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" bash blender/build_all.sh
# 필요: Blender 5.3, Node.js(트랙 데이터 펼치기 + 압축). 압축(npx)이 안 되면 압축 전 GLB 로도 게임은 돌아갑니다.
set -e
BLENDER="${BLENDER:-blender}"
node blender/export_course_input.mjs
"$BLENDER" -b -P blender/build_lobby.py -- --no-render
"$BLENDER" -b -P blender/build_course.py
for f in models/lobby_village.glb models/course_northpia.glb; do
  npx -y @gltf-transform/cli@4 instance "$f" "$f.tmp.glb" --min 5 && \
  npx -y @gltf-transform/cli@4 meshopt "$f.tmp.glb" "$f" && rm -f "$f.tmp.glb" || echo "압축 생략: $f"
done
ls -la models

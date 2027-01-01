#!/bin/sh
# Builds "Neurova Helper.app" into helper/mac/build, for Intel and Apple Silicon Macs.
set -e
cd "$(dirname "$0")"
app="build/Neurova Helper.app/Contents"
rm -rf build
mkdir -p "$app/MacOS"
swiftc -O -target arm64-apple-macos12.0 main.swift -o build/arm64 &
swiftc -O -target x86_64-apple-macos12.0 main.swift -o build/x86_64
wait $!
lipo -create build/x86_64 build/arm64 -output "$app/MacOS/NeurovaHelper"
rm build/x86_64 build/arm64
cp Info.plist "$app/Info.plist"
codesign --force --sign - "build/Neurova Helper.app"
echo "Built helper/mac/build/Neurova Helper.app"

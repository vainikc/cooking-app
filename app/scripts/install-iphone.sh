#!/bin/bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 || ( $# -eq 2 && "$2" != "--install-only" ) ]]; then
  echo "Usage: bash app/scripts/install-iphone.sh DEVICE_ID [--install-only]" >&2
  exit 2
fi

device="$1"
app_root="$(cd "$(dirname "$0")/.." && pwd)"
logs="$app_root/../.logs"
proj="$(basename "$(ls -d "$app_root"/ios/*.xcworkspace 2>/dev/null | head -1)" .xcworkspace)"
workspace="$app_root/ios/$proj.xcworkspace"
if [[ ! -r "$workspace/contents.xcworkspacedata" || ! -f "$app_root/ios/Pods/Manifest.lock" ]]; then
  echo "Generate the iOS project and install CocoaPods first. See README." >&2
  exit 1
fi

# A stable local cache per checkout, outside iCloud-synced Documents.
cache_key="$(printf '%s' "$app_root" | shasum -a 256 | cut -c1-12)"
build_dir="$(getconf DARWIN_USER_TEMP_DIR)/cooking-teacher-build-$cache_key"
mkdir -p "$logs"
if [[ "${2:-}" == "--install-only" ]]; then
  if ! grep -Fq '** BUILD SUCCEEDED **' "$logs/iphone-build.log"; then
    echo "No successful build to install. Run without --install-only first." >&2
    exit 1
  fi
else
  xcodebuild -workspace "$workspace" -scheme "$proj" -configuration Debug \
    -destination "id=$device" -destination-timeout 30 -derivedDataPath "$build_dir" \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration build 2>&1 | tee "$logs/iphone-build.log"
fi

source_app="$build_dir/Build/Products/Debug-iphoneos/$proj.app"
stage="$(mktemp -d /tmp/cooking-teacher-install.XXXXXX)"
app="$stage/$proj.app"
# Preserve the signed bundle contents without carrying Finder metadata.
/usr/bin/ditto --norsrc --qtn --acl "$source_app" "$app"
/usr/bin/codesign --verify --deep --strict "$app"
bundle_id="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")"

xcrun devicectl device install app --device "$device" "$app" 2>&1 | tee "$logs/iphone-install.log"
xcrun devicectl device process launch --console --device "$device" "$bundle_id" 2>&1 | tee "$logs/iphone-console.log"

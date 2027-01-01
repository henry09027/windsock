#!/bin/bash
# Builds a release archive. Real signing happens at export, so no certificate or test device is needed here.
set -euo pipefail
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -derivedDataPath dd -archivePath build/Beenary.xcarchive CURRENT_PROJECT_VERSION="${BUILD_NUMBER:-1}" CODE_SIGNING_ALLOWED=NO archive | grep -E 'error:|ARCHIVE'
# A placeholder signature carries the Sign in with Apple permission through to export.
APP=build/Beenary.xcarchive/Products/Applications/App.app
codesign --force --sign - --entitlements ios/App/App/App.entitlements "$APP"
codesign -d --entitlements - --xml "$APP" | grep -q applesignin && echo "Apple sign-in permission present"
test -f "$APP/GoogleService-Info.plist" && test -f "$APP/PrivacyInfo.xcprivacy" && test -f "$APP/public/index.html" && echo "Resources present"

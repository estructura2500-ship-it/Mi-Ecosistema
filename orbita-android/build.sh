#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
sdk="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
bt="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
mkdir -p build/classes build/assets build/dex
cp ../ecosistema-personal/apps/orbita/focus.js build/assets/
"$bt/aapt" package -f -M AndroidManifest.xml -S res -A build/assets -I "$jar" -F build/base.apk
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar" -d build/classes MainActivity.java
"$bt/d8" --min-api 26 --lib "$jar" --output build/dex build/classes/co/ecosistema/orbita/*.class
cd build/dex
zip -q ../base.apk classes.dex
cd ..
"$bt/zipalign" -f 4 base.apk aligned.apk
if [ ! -f local.jks ]; then
  keytool -genkeypair -keystore local.jks -storepass android -keypass android -alias orbita -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Orbita Local'
fi
"$bt/apksigner" sign --ks local.jks --ks-pass pass:android --out Orbita-2.0.apk aligned.apk
"$bt/apksigner" verify --verbose Orbita-2.0.apk

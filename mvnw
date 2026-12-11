#!/bin/sh
# ----------------------------------------------------------------------------
# Maven Start Up Batch script for Unix
# ----------------------------------------------------------------------------

export MAVEN_PROJECTBASEDIR="${MAVEN_BASEDIR:-`pwd`}"
MAVEN_CONFIG=".mvn/wrapper/maven-wrapper.properties"

# If system mvn exists, we can prioritize or use wrapper
if [ -z "$JAVA_HOME" ] && command -v java >/dev/null; then
    JAVA_CMD="java"
elif [ -n "$JAVA_HOME" ]; then
    JAVA_CMD="$JAVA_HOME/bin/java"
else
    JAVA_CMD="java"
fi

# Check if mvn is installed locally
if command -v mvn >/dev/null 2>&1; then
    exec mvn "$@"
fi

# Otherwise, download maven or maven wrapper jar if needed
WRAPPER_DIR="$HOME/.m2/wrapper/dists"
WRAPPER_VER="3.9.12"
MAVEN_HOME="$WRAPPER_DIR/apache-maven-$WRAPPER_VER"

if [ ! -d "$MAVEN_HOME" ]; then
    echo "Downloading Apache Maven $WRAPPER_VER..."
    mkdir -p "$WRAPPER_DIR"
    ZIP_FILE="$WRAPPER_DIR/apache-maven-$WRAPPER_VER-bin.zip"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL "https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$WRAPPER_VER/apache-maven-$WRAPPER_VER-bin.zip" -o "$ZIP_FILE"
    elif command -v wget >/dev/null 2>&1; then
        wget -q "https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$WRAPPER_VER/apache-maven-$WRAPPER_VER-bin.zip" -O "$ZIP_FILE"
    fi
    if [ -f "$ZIP_FILE" ]; then
        unzip -q -o "$ZIP_FILE" -d "$WRAPPER_DIR"
        rm -f "$ZIP_FILE"
    fi
fi

if [ -x "$MAVEN_HOME/bin/mvn" ]; then
    exec "$MAVEN_HOME/bin/mvn" "$@"
fi

echo "Maven not found and could not be downloaded. Please install Maven manually (e.g. sudo dnf install maven or sudo apt install maven)."
exit 1

#!/bin/bash
# Fix all platform module variables to use globalThis

cd "$(dirname "$0")/src/system"

# Array of modules: varName:fileName:globalName
modules=(
    "CS:crypto-scrypt:CRYPTO_CS"
    "CH:crypto-helpers:CRYPTO_CH"
    "FF:fetch-file:FETCH_FILE"
    "PJ:post-json:POST_JSON"
    "SS:settings-store:SETTINGS_STORE"
    "SST:storage-streams:STORAGE_STREAMS"
    "WS:websocket:WEBSOCKET"
)

for module in "${modules[@]}"; do
    IFS=':' read -r varName fileName globalName <<< "$module"
    file="${fileName}.ts"

    echo "Processing $file (var: $varName, global: __ONE_CORE_${globalName}__)..."

    if [ ! -f "$file" ]; then
        echo "  Skipping - file not found"
        continue
    fi

    # Check if already converted
    if grep -q "__ONE_CORE_${globalName}__" "$file"; then
        echo "  Already converted, skipping"
        continue
    fi

    # Create backup
    cp "$file" "${file}.bak"

    # Find the type definitions and let statement
    typePrefix=$(echo "$varName" | tr '[:upper:]' '[:lower:]')

    # Create a temp file with the fix
    cat "$file" | awk -v var="$varName" -v global="__ONE_CORE_${globalName}__" -v getter="get${varName}" '
        /^let '"$varName"':/ {
            # Print the type definitions that should be above
            print ""
            print "// Use globalThis to persist across module re-instantiations"
            print "declare global {"
            print "    var " global ": any;"
            print "}"
            print ""
            print "function " getter "(): any {"
            print "    const val = globalThis." global ";"
            print "    if (!val) {"
            print "        throw new Error(\"" var " not initialized - platform not loaded\");"
            print "    }"
            print "    return val;"
            print "}"
            next
        }
        /^export function setPlatformFor'"${varName:0:1}${varName:1:1}"'/ {
            print $0
            getline
            print "    globalThis." global " = exports;"
            next
        }
        {
            # Replace var. with getter().
            gsub(/'"$varName"'\./, getter "()")
            print
        }
    ' > "${file}.new"

    # Check if conversion worked
    if [ -s "${file}.new" ]; then
        mv "${file}.new" "$file"
        echo "  ✓ Converted successfully"
    else
        echo "  ✗ Conversion failed, restoring backup"
        mv "${file}.bak" "$file"
    fi
done

echo "Done!"

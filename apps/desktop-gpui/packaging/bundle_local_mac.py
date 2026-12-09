#!/usr/bin/env python3
"""Package the local-only Apple Silicon app with the existing Anarlog identity."""

import argparse
import plistlib
import shutil
import subprocess
from pathlib import Path

from bundle import PACKAGING, build_macos_info_plist, load_config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    config = load_config("stable", "aarch64-apple-darwin")
    app = args.out / "Anarlog.app"
    contents = app / "Contents"
    executable = contents / "MacOS" / config["mainBinaryName"]
    executable.parent.mkdir(parents=True, exist_ok=False)
    shutil.copy(args.binary, executable)
    frameworks = contents / "Frameworks"
    frameworks.mkdir()
    cloudsync = PACKAGING.parents[2] / "crates/cloudsync/vendor/cloudsync/macos/aarch64/cloudsync.dylib"
    shutil.copy2(cloudsync, frameworks / cloudsync.name)
    resources = contents / "Resources"
    resources.mkdir()
    shutil.copy(PACKAGING / "resources/stable/AppIcon.icns", resources / "AppIcon.icns")
    (resources / "icons").mkdir()
    for source, destination in config["bundle"]["resources"].items():
        if destination.startswith("icons/") and destination.endswith(".icns"):
            shutil.copy(PACKAGING / source, resources / destination)
    shutil.copytree(
        PACKAGING / "resources/notification-icons",
        resources / "notification-icons",
        copy_function=shutil.copy,
    )
    metal_bundle = resources / "mlx-swift_Cmlx.bundle"
    metal_bundle.mkdir()
    shutil.copy(args.binary.with_name("mlx.metallib"), metal_bundle / "default.metallib")
    shutil.copy(PACKAGING.parents[2] / "LICENSE", resources / "LICENSE.txt")

    info = build_macos_info_plist(config, args.version)
    for key in (
        "CFBundleURLTypes",
        "NSContactsUsageDescription",
        "NSCalendarsFullAccessUsageDescription",
        "NSRemindersFullAccessUsageDescription",
        "NSLocalNetworkUsageDescription",
    ):
        info.pop(key, None)
    info["AnarlogSourceCommit"] = args.commit
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    (contents / "PkgInfo").write_bytes(b"APPL????")
    entitlements = args.out / "LocalEntitlements.plist"
    entitlements.write_bytes(plistlib.dumps({"com.apple.security.device.audio-input": True}))
    subprocess.run(
        ["codesign", "--force", "--sign", "-", "--entitlements", str(entitlements), str(app)],
        check=True,
    )
    subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)], check=True)
    subprocess.run(
        ["ditto", "-c", "-k", "--norsrc", "--noextattr", "--keepParent", str(app),
         str(args.out / "Anarlog-macOS-arm64.zip")],
        check=True,
    )


if __name__ == "__main__":
    main()

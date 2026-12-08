use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
    if target_os == "windows" && target_env == "gnu" {
        if let Ok(output) = Command::new("gcc").arg("-print-file-name=libpthread.a").output() {
            let path_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
            let src = PathBuf::from(&path_str);
            if src.exists() {
                let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap()).join("static-mingw");
                let _ = fs::create_dir_all(&out_dir);
                let _ = fs::copy(&src, out_dir.join("libpthread.a"));
                if let Some(parent) = src.parent() {
                    let wp = parent.join("libwinpthread.a");
                    if wp.exists() {
                        let _ = fs::copy(wp, out_dir.join("libwinpthread.a"));
                    }
                }
                println!("cargo:rustc-link-search=native={}", out_dir.display());
            }
        }
        println!("cargo:rustc-link-arg=-static-libgcc");
        println!("cargo:rustc-link-arg=-static-libstdc++");
        println!("cargo:rustc-link-arg=-Wl,--allow-multiple-definition");
    }
}

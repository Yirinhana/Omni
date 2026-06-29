fn main() {
    tauri_build::build();

    // Windows Release: 嵌入管理员权限 manifest
    // Dev 模式不需要管理员权限，避免频繁 UAC 弹窗
    // TODO: 修复 embed_resource 依赖问题后再启用
    /*
    #[cfg(target_os = "windows")]
    #[cfg(not(debug_assertions))]
    {
        let manifest = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("res")
            .join("omni-factory.manifest");
        if manifest.exists() {
            println!("cargo:rerun-if-changed=res/omni-factory.manifest");
            embed_resource::compile(manifest, embed_resource::NONE);
        }
    }
    */
}

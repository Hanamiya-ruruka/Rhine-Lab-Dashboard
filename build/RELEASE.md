# Windows 便携版发行与签名

正式标签使用 `v主版本.次版本.修订号`，与宿主程序集一致。工作流测试后生成草稿。私钥不进入 GitHub Actions。发布前须在持有密钥的 Windows 账户下，用 PowerShell 7.4 或更高版本完成以下步骤。

1. 从对应标签的工作流下载 ZIP 和同名 `.sha256`，确认标签、提交和草稿中的文件一致。检查发行清单，试运行解压后的程序。
2. 在仓库根目录执行以下命令，替换实际路径。

   ```powershell
   $zip = 'D:\Release\Rhine-Lab-Dashboard-v2.3.0-win-x64.zip'
   ./build/Test-Package.ps1 -AllowUnsigned -Zip $zip
   ./build/Sign.ps1 -Zip $zip
   ./build/Test-Package.ps1 -RequireSignature -Zip $zip
   ```

3. 确认输出包含 `Verified release signature`，把同名 `.zip.sig` 附加到同一个草稿。核对 ZIP、SHA-256、签名三份资产后正式发布。签名后不要重新压缩。缺少签名时客户端拒绝安装。

验证公钥为 `build/release.pub`。私钥由 DPAPI 绑定到签名账户，位于 `%LOCALAPPDATA%\RhineReleaseSigning\release-v1.dpapi`。请保护签名账户及其可恢复备份。单独复制加密文件到另一台机器不足以恢复密钥。首次初始化后不要重新生成公钥。密钥丢失或更换会使已安装的客户端无法验证新版本，需另行安排信任迁移。

应用内签名只用于更新包验证，不是 Windows Authenticode 签名。开发测试用 `./tools/check-installer.ps1` 临时生成独立密钥，不需要正式密钥。

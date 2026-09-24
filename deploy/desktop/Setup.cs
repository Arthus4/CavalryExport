using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Windows.Forms;

class Setup {
    // Per-user, versioned installation. Never writes to the workspace/data folder.
    [STAThread] static void Main(){
        Application.EnableVisualStyles();
        if(MessageBox.Show("Install Cavalry Node for this Windows user? Projects and media stay on this computer.","Cavalry Node Setup",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
        string baseDir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Cavalry Node");
        string stage=Path.Combine(baseDir,"install-"+Guid.NewGuid().ToString("N"));
        try{
            Directory.CreateDirectory(stage);
            using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
                foreach(var entry in zip.Entries){
                    string target=Path.GetFullPath(Path.Combine(stage,entry.FullName));
                    if(!target.StartsWith(stage+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||entry.FullName.Contains(":"))throw new Exception("Invalid installation package.");
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    if(entry.Name!="")entry.ExtractToFile(target,false);
                }
            }
            foreach(string line in File.ReadAllLines(Path.Combine(stage,"SHA256SUMS"))){
                string hash=line.Substring(0,64),name=line.Substring(66);
                string file=Path.GetFullPath(Path.Combine(stage,name));
                if(!file.StartsWith(stage+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new Exception("Invalid checksum path.");
                using(var sha=SHA256.Create())using(var input=File.OpenRead(file)){
                    string actual=BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
                    if(actual!=hash)throw new Exception("Installation checksum failed: "+name);
                }
            }
            string targetExe=Path.Combine(stage,"Cavalry Node.exe");
            Type shellType=Type.GetTypeFromProgID("WScript.Shell");object shell=Activator.CreateInstance(shellType);
            string shortcutPath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Cavalry Node.lnk");
            object shortcut=shellType.InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{shortcutPath});
            shortcut.GetType().InvokeMember("TargetPath",BindingFlags.SetProperty,null,shortcut,new object[]{targetExe});
            shortcut.GetType().InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,shortcut,new object[]{stage});
            shortcut.GetType().InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
            MessageBox.Show("Cavalry Node is installed. Open it from the Start menu. Previous installations and your data were preserved.","Cavalry Node");
            Process.Start(new ProcessStartInfo(targetExe){UseShellExecute=true});
        }catch(Exception e){MessageBox.Show("Installation failed. Your data has not been changed.\n"+e.Message,"Cavalry Node");}
    }
}

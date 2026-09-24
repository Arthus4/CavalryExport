using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;

class Launcher : Form {
    readonly string root=AppDomain.CurrentDomain.BaseDirectory;
    readonly string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Cavalry Node","workspace");
    readonly Label status=new Label {Text="Your Studio, running on this computer.",AutoSize=true,Left=24,Top=24};
    readonly TextBox platform=new TextBox {Left=24,Top=144,Width=440};
    readonly TextBox email=new TextBox {Left=24,Top=92,Width=440};
    readonly Button start=new Button {Text="Start Studio",Left=24,Top=188,Width=160,Height=44};
    readonly Button open=new Button {Text="Open Studio",Left=200,Top=188,Width=160,Height=44,Enabled=false};
    readonly NotifyIcon tray=new NotifyIcon {Icon=SystemIcons.Application,Text="Cavalry Node"};
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    Process node; string studioUrl; string error=""; bool stopping;
    public Launcher() {
        Text="Cavalry Node";ClientSize=new Size(488,316);Font=new Font("Segoe UI",10);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
        Controls.Add(status);Controls.Add(new Label{Text="Your platform account email",AutoSize=true,Left=24,Top=64});Controls.Add(email);Controls.Add(new Label{Text="Platform URL (when available)",AutoSize=true,Left=24,Top=120});Controls.Add(platform);Controls.Add(start);Controls.Add(open);
        var folder=new LinkLabel{Text="Open data folder",AutoSize=true,Left=24,Top=256};Controls.Add(folder);
        folder.LinkClicked+=(s,e)=>{Directory.CreateDirectory(data);Process.Start(new ProcessStartInfo(data){UseShellExecute=true});};
        Controls.Add(new Label{Text="Close this window to keep the server in the notification area.",AutoSize=true,Left=24,Top=284,Font=new Font("Segoe UI",8)});
        string saved=Path.Combine(data,"desktop-owner");if(File.Exists(saved)){email.Text=(string)json.Deserialize<Dictionary<string,object>>(File.ReadAllText(saved))["email"];email.ReadOnly=true;var config=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(saved));if(config.ContainsKey("platform")&&config["platform"]!=null){platform.Text=(string)config["platform"];platform.ReadOnly=true;}}
        string preset=Path.Combine(root,"platform.json");if(platform.Text==""&&File.Exists(preset))platform.Text=(string)json.Deserialize<Dictionary<string,object>>(File.ReadAllText(preset))["url"];
        var menu=new ContextMenuStrip();menu.Items.Add("Open Studio",null,(s,e)=>OpenStudio());menu.Items.Add("Show Cavalry Node",null,(s,e)=>{Show();Activate();});menu.Items.Add("Stop and quit",null,(s,e)=>Stop());tray.ContextMenuStrip=menu;tray.DoubleClick+=(s,e)=>{Show();Activate();};
        start.Click+=(s,e)=>StartNode();open.Click+=(s,e)=>OpenStudio();
        FormClosing+=(s,e)=>{if(!stopping&&node!=null&&!node.HasExited){e.Cancel=true;Hide();tray.Visible=true;}};
    }
    void StartNode(){
        if(email.Text.Length>254||!System.Text.RegularExpressions.Regex.IsMatch(email.Text.Trim(),@"^[^\s@]+@[^\s@]+\.[^\s@]+$")){MessageBox.Show(this,"Enter a valid email.");return;}
        try{
            Directory.CreateDirectory(data);
            var acl=new System.Security.AccessControl.DirectorySecurity();
            acl.SetAccessRuleProtection(true,false);
            acl.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(System.Security.Principal.WindowsIdentity.GetCurrent().User,System.Security.AccessControl.FileSystemRights.FullControl,System.Security.AccessControl.InheritanceFlags.ContainerInherit|System.Security.AccessControl.InheritanceFlags.ObjectInherit,System.Security.AccessControl.PropagationFlags.None,System.Security.AccessControl.AccessControlType.Allow));
            new DirectoryInfo(data).SetAccessControl(acl);
            var info=new ProcessStartInfo(Path.Combine(root,"node.exe"),"--experimental-strip-types scripts/desktop.mjs"){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};
            node=new Process{StartInfo=info,EnableRaisingEvents=true};error="";
            node.OutputDataReceived+=(s,e)=>{if(e.Data==null||!e.Data.StartsWith("{\"event\":\"ready\""))return;var ready=json.Deserialize<Dictionary<string,object>>(e.Data);BeginInvoke((Action)(()=>{studioUrl=(string)ready["url"];status.Text="Studio is running locally.";open.Enabled=true;tray.Visible=true;OpenStudio();}));};
            node.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)error=(error+e.Data+Environment.NewLine);if(error.Length>8000)error=error.Substring(error.Length-8000);};
            node.Exited+=(s,e)=>{if(!IsDisposed)BeginInvoke((Action)(()=>{open.Enabled=false;start.Enabled=true;email.Enabled=true;status.Text="Studio is stopped.";if(!stopping&&node.ExitCode!=0){Show();MessageBox.Show(this,error.Length>0?error:"The local server could not start.","Cavalry Node");}}));};
            start.Enabled=false;email.Enabled=false;status.Text="Starting local server...";
            node.Start();node.BeginOutputReadLine();node.BeginErrorReadLine();
            node.StandardInput.WriteLine(json.Serialize(new {dataDir=data,ownerEmail=email.Text.Trim().ToLowerInvariant(),platform=platform.Text.Trim()==""?null:platform.Text.Trim()}));node.StandardInput.Flush();
        }catch(Exception ex){start.Enabled=true;email.Enabled=true;MessageBox.Show(this,ex.Message,"Cavalry Node");}
    }
    void OpenStudio(){if(studioUrl!=null){Process.Start(new ProcessStartInfo(studioUrl){UseShellExecute=true});studioUrl=studioUrl.Split('#')[0];}}
    async void Stop(){
        if(stopping)return;stopping=true;Show();status.Text="Stopping. Waiting for active requests...";start.Enabled=false;open.Enabled=false;
        if(node!=null&&!node.HasExited){node.StandardInput.Close();await System.Threading.Tasks.Task.Run(()=>node.WaitForExit());}
        tray.Visible=false;tray.Dispose();Close();
    }
    [STAThread] static void Main(){
        bool created;using(var mutex=new Mutex(true,"Local\\CavalryNode-"+System.Security.Principal.WindowsIdentity.GetCurrent().User.Value,out created)){
            if(!created){MessageBox.Show("Cavalry Node is already running. Open it from the notification area.");return;}
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            try{Application.Run(new Launcher());}catch(Exception e){MessageBox.Show(e.Message,"Cavalry Node");}
        }
    }
}

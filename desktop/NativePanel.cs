using System;
using System.IO;
using System.IO.Pipes;
using System.Drawing;
using System.Text;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Runtime.InteropServices;

class CavalryButton : Button {
    protected override void OnPaint(PaintEventArgs e){base.OnPaint(e);if(!Enabled){using(var brush=new SolidBrush(BackColor))e.Graphics.FillRectangle(brush,ClientRectangle);using(var pen=new Pen(FlatAppearance.BorderColor))e.Graphics.DrawRectangle(pen,0,0,Width-1,Height-1);TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,Color.FromArgb(128,128,139),TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);}}
}
class CavalryPanel : Form {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Data = Environment.GetEnvironmentVariable("CAVALRY_DESKTOP_DATA_DIR") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Cavalry Node", "workspace");
    static readonly string StateDir = Path.GetDirectoryName(Data);
    static readonly string SessionFile = Path.Combine(StateDir, "native-session.dat");
    static readonly string PipeName = "Cavalry-" + WindowsIdentity.GetCurrent().User.Value + "-" + BitConverter.ToString(SHA256.Create().ComputeHash(Encoding.UTF8.GetBytes(Data))).Replace("-", "").Substring(0,16);
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Label state = new Label(), account = new Label(), working = new Label(), code = new Label();
    readonly ProgressBar progress = new ProgressBar();
    readonly Button login = new CavalryButton(), studio = new CavalryButton(), assistant = new CavalryButton(), folder = new CavalryButton(), openFolder = new CavalryButton();
    Process backend;
    IntPtr job;
    bool stopping, connected;
    string phase = "setup", workingPath = "", platform = "";
    Task closing;
    readonly TaskCompletionSource<bool> exited = new TaskCompletionSource<bool>();

    public CavalryPanel() {
        Text="Cavalry Desktop"; ClientSize=new Size(400,508); FormBorderStyle=FormBorderStyle.FixedToolWindow; MaximizeBox=false; MinimizeBox=false; ShowInTaskbar=false;
        BackColor=Color.FromArgb(11,11,13); ForeColor=Color.FromArgb(242,242,240); Font=new Font("Segoe UI",10); AutoScaleDimensions=new SizeF(96F,96F); AutoScaleMode=AutoScaleMode.Dpi;
        try { using(var stream=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("cavalry.png")) using(var bitmap=new Bitmap(stream)) Icon=Icon.FromHandle(bitmap.GetHicon()); } catch { Icon=SystemIcons.Application; }
        tray.Icon=Icon; tray.Text="Cavalry Desktop"; tray.Visible=true; tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left){if(Visible)Hide();else ShowPanel();}};
        var menu=new ContextMenuStrip();menu.Items.Add("Open Cavalry",null,(s,e)=>ShowPanel());menu.Items.Add("Open Studio in browser",null,(s,e)=>Send("studio"));menu.Items.Add("Quit Cavalry",null,async(s,e)=>await Stop());tray.ContextMenuStrip=menu;
        AddLabel(new Label(),"Cavalry Desktop",24,22,352,36,18,FontStyle.Bold);
        AddLabel(new Label(),"Your files. Your computer.",24,60,352,28,10,FontStyle.Regular);
        AddLabel(state,"Preparing Cavalry…",24,108,352,48,12,FontStyle.Bold);
        AddLabel(account,"",24,160,352,32,10,FontStyle.Regular);
        AddLabel(code,"",24,196,352,28,11,FontStyle.Bold);
        progress.SetBounds(24,230,352,8);progress.Style=ProgressBarStyle.Marquee;Controls.Add(progress);
        AddButton(login,"Sign in with Cavalry",24,252,352,(s,e)=>Send(phase=="error"?"retry":phase=="authorizing"?"cancel":connected?"logout":"login"));login.Enabled=false;
        AddButton(studio,"Open Studio in browser",24,304,352,(s,e)=>Send("studio"));studio.Enabled=false;
        AddButton(assistant,"Connect Hermes via MCP",24,362,352,(s,e)=>Send("assistant"));assistant.Enabled=false;
        AddLabel(working,"No working folder selected",24,414,352,24,9,FontStyle.Regular);
        AddButton(folder,"Choose folder",24,446,170,(s,e)=>ChooseFolder());folder.Enabled=false;
        AddButton(openFolder,"Open folder",206,446,170,(s,e)=>{if(Directory.Exists(workingPath))Process.Start(new ProcessStartInfo(workingPath){UseShellExecute=true});});openFolder.Enabled=false;
        KeyPreview=true;KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape){Hide();e.Handled=true;}};
        FormClosing+=async(s,e)=>{if(!stopping){e.Cancel=true;if(e.CloseReason==CloseReason.WindowsShutDown)await Stop();else Hide();}};
        Shown+=(s,e)=>{StartBackend();};
        Task pipeLoop=Listen();
    }
    void AddLabel(Label label,string text,int x,int y,int width,int height,int size,FontStyle style){label.Text=text;label.SetBounds(x,y,width,height);label.Font=new Font("Segoe UI",size,style);label.AutoEllipsis=true;Controls.Add(label);}
    void AddButton(Button button,string text,int x,int y,int width,EventHandler action){button.Text=text;button.SetBounds(x,y,width,44);button.FlatStyle=FlatStyle.Flat;button.FlatAppearance.BorderColor=Color.FromArgb(48,48,56);button.BackColor=Color.FromArgb(25,25,30);button.ForeColor=ForeColor;button.Click+=action;Controls.Add(button);}
    void ShowPanel(){var area=Screen.FromPoint(Cursor.Position).WorkingArea;Location=new Point(Math.Max(area.Left,area.Right-Width-12),Math.Max(area.Top,area.Bottom-Height-12));Show();Activate();}
    void ChooseFolder(){using(var chooser=new FolderBrowserDialog()){chooser.Description="Choose the Cavalry working folder (media and renders)";chooser.ShowNewFolderButton=true;if(Directory.Exists(workingPath))chooser.SelectedPath=workingPath;if(chooser.ShowDialog(this)==DialogResult.OK)Send(new {type="folder",folder=chooser.SelectedPath});}}
    void Send(string action){Send(new {type=action});}
    void Send(object action){try{if(backend!=null&&!backend.HasExited){backend.StandardInput.WriteLine(Json.Serialize(action));backend.StandardInput.Flush();}}catch{state.Text="Desktop stopped. Reopen Cavalry.";}}
    object ReadSession(){try{return Json.DeserializeObject(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(SessionFile),null,DataProtectionScope.CurrentUser)));}catch{return null;}}
    void SaveSession(object value){if(value==null){if(File.Exists(SessionFile))File.Delete(SessionFile);return;}Directory.CreateDirectory(StateDir);var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(Json.Serialize(value)),null,DataProtectionScope.CurrentUser);File.WriteAllBytes(SessionFile+".pending",bytes);if(File.Exists(SessionFile))File.Replace(SessionFile+".pending",SessionFile,null);else File.Move(SessionFile+".pending",SessionFile);}
    void StartBackend(){
        try {
            Directory.CreateDirectory(StateDir);
            var info=NodeInfo("");info.RedirectStandardInput=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
            backend=new Process{StartInfo=info,EnableRaisingEvents=true};
            backend.OutputDataReceived+=(s,e)=>{if(e.Data==null||e.Data.Length>20000)return;try{var item=Json.Deserialize<Dictionary<string,object>>(e.Data);BeginInvoke((Action)(()=>Receive(item)));}catch{}};
            backend.ErrorDataReceived+=(s,e)=>{}; // Never display raw provider output or secrets.
            backend.Exited+=(s,e)=>{exited.TrySetResult(true);if(!stopping&&!IsDisposed)BeginInvoke((Action)(()=>{state.Text="Desktop stopped. Please reopen Cavalry.";login.Enabled=false;studio.Enabled=false;}));};
            backend.Start();job=CreateJobObject(IntPtr.Zero,null);var limits=new ExtendedLimits();limits.Basic.LimitFlags=0x2000;int size=Marshal.SizeOf(limits);IntPtr ptr=Marshal.AllocHGlobal(size);try{Marshal.StructureToPtr(limits,ptr,false);if(job==IntPtr.Zero||!SetInformationJobObject(job,9,ptr,(uint)size)||!AssignProcessToJobObject(job,backend.Handle))throw new Exception("Could not protect background processes.");}finally{Marshal.FreeHGlobal(ptr);}
            backend.BeginOutputReadLine();backend.BeginErrorReadLine();Send(new {type="init",dataDir=Data,session=ReadSession()});
        }catch(Exception e){try{if(backend!=null&&!backend.HasExited)backend.Kill();}catch{}state.Text=e.Message;login.Enabled=false;}
    }
    static ProcessStartInfo NodeInfo(string extra){return new ProcessStartInfo(Path.Combine(Root,"app","node.exe"),"--experimental-strip-types \""+Path.Combine(Root,"app","desktop","native-companion.mjs")+"\" "+extra){WorkingDirectory=Path.Combine(Root,"app"),UseShellExecute=false,CreateNoWindow=true};}
    static string Value(Dictionary<string,object> data,string name){return data.ContainsKey(name)&&data[name]!=null?Convert.ToString(data[name]):"";}
    void Receive(Dictionary<string,object> data){
        if(stopping)return;string type=Value(data,"type");
        if(type=="session"){try{SaveSession(data["value"]);}catch{state.Text="Could not save your Windows session.";}return;}
        if(type=="open"){Uri url;if(Uri.TryCreate(Value(data,"url"),UriKind.Absolute,out url)&&url.GetLeftPart(UriPartial.Authority)==platform&&(url.Scheme=="http"||url.Scheme=="https"))Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true});return;}
        if(type!="state")return;
        phase=Value(data,"phase");platform=Value(data,"platform");connected=data.ContainsKey("online")&&data["online"] is bool&&(bool)data["online"];
        state.Text=Value(data,"message");account.Text=Value(data,"email");code.Text=Value(data,"code");
        workingPath=Value(data,"folder");working.Text=workingPath==""?"Choose a folder after signing in":workingPath;
        bool expanded=phase=="setup"||phase=="connecting"||phase=="authorizing";
        account.Visible=!String.IsNullOrEmpty(account.Text);
        int shift=expanded?0:account.Visible?-56:-88;float scale;using(var graphics=CreateGraphics())scale=graphics.DpiY/96F;ClientSize=new Size((int)(400*scale),(int)((508+shift)*scale));login.Top=(int)((252+shift)*scale);studio.Top=(int)((304+shift)*scale);assistant.Top=(int)((362+shift)*scale);working.Top=(int)((414+shift)*scale);folder.Top=(int)((446+shift)*scale);openFolder.Top=(int)((446+shift)*scale);
        code.Visible=phase=="authorizing";
        progress.Visible=phase=="setup"||phase=="connecting";var p=data.ContainsKey("progress")?data["progress"] as Dictionary<string,object>:null;
        if(p!=null){progress.Style=ProgressBarStyle.Continuous;int total=Convert.ToInt32(p["total"]),step=Convert.ToInt32(p["step"]);progress.Maximum=total*100;progress.Value=Math.Max(0,Math.Min(total*100,(step==total?total:Math.Max(0,step-1))*100+(p["percent"]==null?0:Convert.ToInt32(p["percent"]))));}else progress.Style=ProgressBarStyle.Marquee;
        login.Enabled=phase=="login"||phase=="ready"||phase=="authorizing"||phase=="error";login.Text=phase=="error"?"Retry setup":phase=="authorizing"?"Cancel sign-in":connected?"Switch account":"Sign in with Cavalry";
        studio.Enabled=connected;assistant.Enabled=connected;folder.Enabled=connected;openFolder.Enabled=connected&&Directory.Exists(workingPath);
        tray.Text=connected?"Cavalry Desktop · Connected":"Cavalry Desktop · "+(phase=="setup"?"Preparing":"Sign in");
    }
    async Task Listen(){
        while(!stopping){try{
            var security=new PipeSecurity();security.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
            using(var pipe=new NamedPipeServerStream(PipeName,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,security)){
                await pipe.WaitForConnectionAsync();using(var reader=new StreamReader(pipe,Encoding.UTF8,false,1024,true))using(var writer=new StreamWriter(pipe,Encoding.UTF8,1024,true){AutoFlush=true}){
                    string command=await reader.ReadLineAsync();if(command!=null&&command.Length<4096){if(command=="quit")await Stop();else if(command.StartsWith("cavalry-desktop://",StringComparison.Ordinal)){Send(new {type="link",url=command});ShowPanel();}else ShowPanel();}await writer.WriteLineAsync("ok");
                }
            }
        }catch{}if(!stopping)await Task.Delay(500);}
    }
    async Task Stop(){if(closing!=null){await closing;return;}stopping=true;closing=StopCore();await closing;}
    async Task StopCore(){state.Text="Stopping Desktop…";login.Enabled=false;try{if(backend!=null&&!backend.HasExited){backend.StandardInput.Close();await exited.Task;}}finally{if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}tray.Visible=false;tray.Dispose();Close();}}
    static bool Forward(string command){try{using(var pipe=new NamedPipeClientStream(".",PipeName,PipeDirection.InOut,PipeOptions.None)){pipe.Connect(3000);using(var writer=new StreamWriter(pipe,Encoding.UTF8,1024,true){AutoFlush=true})using(var reader=new StreamReader(pipe,Encoding.UTF8,false,1024,true)){writer.WriteLine(command);string response=reader.ReadLine();return response=="ok"||command=="quit";}}}catch{return false;}}
    [STAThread] static int Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        bool created;using(var mutex=new Mutex(true,"Local\\"+PipeName,out created)){
            bool shutdown=Array.IndexOf(args,"--shutdown-for-setup")>=0;
            if(!created)return Forward(shutdown?"quit":args.Length>0?args[0]:"show")?0:1;
            if(shutdown)return 0;
            if(Array.IndexOf(args,"--uninstall-cleanup")>=0){try{var p=Process.Start(NodeInfo("--cleanup"));p.WaitForExit();return p.ExitCode;}catch{return 1;}}
            try{Application.Run(new CavalryPanel());return 0;}catch(Exception e){MessageBox.Show(e.Message,"Cavalry Desktop");return 1;}
        }
    }
    [StructLayout(LayoutKind.Sequential)] struct BasicLimits {public long PerProcess,PerJob;public uint LimitFlags;public UIntPtr Min,Max;public uint Active;public UIntPtr Affinity;public uint Priority,Scheduling;}
    [StructLayout(LayoutKind.Sequential)] struct IOCounters {public ulong ReadCount,WriteCount,OtherCount,ReadBytes,WriteBytes,OtherBytes;}
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {public BasicLimits Basic;public IOCounters IO;public UIntPtr ProcessMemory,JobMemory,PeakProcess,PeakJob;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int type,IntPtr info,uint size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
}

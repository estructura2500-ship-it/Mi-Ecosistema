package com.pulso.personal;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;

final class UpdateManager {
 private static final String BASE="https://github.com/estructura2500-ship-it/Mi-Ecosistema/releases/download/pulso-android-stable/";
 private static final String APK=BASE+"pulso-android.apk";
 private static final long MAX_APK=50L*1024*1024;
 private final MainActivity activity;
 private final AtomicBoolean busy=new AtomicBoolean(false);
 private volatile Release required;
 private AlertDialog gate;
 private long lastAutomaticCheck=0;
 private String gateStatus="";
 private android.content.SharedPreferences preferences(){return activity.getSharedPreferences("pulso_update_gate_v1",Context.MODE_PRIVATE);}
 UpdateManager(MainActivity activity){
  this.activity=activity;
  try{
   String cached=preferences().getString("required",null);
   if(cached!=null){Release previous=new Release(new JSONObject(cached));if(previous.code>version(installed()))required=previous;else preferences().edit().remove("required").apply();}
  }catch(Exception e){preferences().edit().remove("required").apply();}
 }
 boolean isRequired(){return required!=null;}
 void resume(){
  if(isRequired())showGate();
  if(System.currentTimeMillis()-lastAutomaticCheck>=60000)check(false);
 }
 private void rememberRequired(Release release){
  required=release;preferences().edit().putString("required",release.raw).apply();
 }
 private void clearRequired(){
  required=null;preferences().edit().remove("required").apply();gateStatus="";
  if(gate!=null){gate.dismiss();gate=null;}
 }
 private void showGate(){
  if(activity.isFinishing()||activity.isDestroyed()||required==null)return;
  try{activity.stopService(new Intent(activity,ClockService.class));}catch(Exception ignored){}
  if(gate==null||!gate.isShowing()){
   gate=new AlertDialog.Builder(activity).setTitle("Actualización obligatoria de PULSO")
    .setMessage("").setCancelable(false).setPositiveButton("Actualizar ahora",null)
    .setNeutralButton("Comprobar versión",null).setNegativeButton("Ajustes",null).create();
   gate.setCanceledOnTouchOutside(false);gate.show();
   gate.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{Release current=required;if(current!=null){if(!activity.getPackageManager().canRequestPackageInstalls())installationHelp();else download(current);}});
   gate.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->check(true));
   gate.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v->installationHelp());
  }
  gate.setMessage("Nueva versión "+required.name+" disponible. Instálala para seguir utilizando PULSO.\n\n"+required.notes+"\n\nTu información y los tiempos guardados se conservan si la firma coincide. No desinstales la aplicación. Android te pedirá confirmar la instalación."+(gateStatus.isEmpty()?"":"\n\n"+gateStatus));
  gate.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(!busy.get());
  gate.getButton(AlertDialog.BUTTON_NEUTRAL).setEnabled(!busy.get());
 }
 private void status(String value){gateStatus=value;if(isRequired())showGate();}

 private void ui(Runnable r){activity.runOnUiThread(()->{if(!activity.isFinishing()&&!activity.isDestroyed())r.run();});}
 private void message(String title,String text){new AlertDialog.Builder(activity).setTitle(title).setMessage(text).setPositiveButton("Aceptar",null).show();}
 private static long version(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
 private PackageInfo installed() throws Exception{return activity.getPackageManager().getPackageInfo(activity.getPackageName(),signingFlags());}
 private static int signingFlags(){return Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;}
 private static Set<String> signers(PackageInfo p)throws Exception{
  Signature[] signatures=Build.VERSION.SDK_INT>=28?(p.signingInfo==null?null:p.signingInfo.getApkContentsSigners()):p.signatures;
  if(signatures==null||signatures.length==0)throw new IOException("Firma no disponible");
  Set<String> set=new HashSet<>();for(Signature signature:signatures)set.add(hex(MessageDigest.getInstance("SHA-256").digest(signature.toByteArray())));return set;
 }
 private static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte x:bytes)b.append(String.format(Locale.US,"%02x",x&255));return b.toString();}
 private static boolean trusted(URL url){String h=url.getHost().toLowerCase(Locale.ROOT);return "https".equals(url.getProtocol())&&(url.getPort()==-1||url.getPort()==443)&&(h.equals("github.com")||h.equals("release-assets.githubusercontent.com")||h.equals("objects.githubusercontent.com")||h.equals("github-releases.githubusercontent.com"));}
 private static HttpURLConnection connect(String address) throws Exception{
  URL url=new URL(address);
  for(int n=0;n<6;n++){
   if(!trusted(url))throw new IOException("Servidor de actualización no autorizado");
   HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(25000);c.setRequestProperty("Cache-Control","no-cache");c.setRequestProperty("User-Agent","PULSO-Android");
   int code=c.getResponseCode();if(code==200)return c;
   if(code==301||code==302||code==303||code==307||code==308){String next=c.getHeaderField("Location");c.disconnect();if(next==null)throw new IOException("Redirección inválida");url=new URL(url,next);continue;}
   c.disconnect();throw new IOException("Servidor de versiones: HTTP "+code);
  }throw new IOException("Demasiadas redirecciones");
 }
 private static byte[] readSmall(String url)throws Exception{
  HttpURLConnection c=connect(url);try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){if(out.size()+n>32768)throw new IOException("Información de versión demasiado extensa");out.write(b,0,n);}return out.toByteArray();}finally{c.disconnect();}
 }
 private static final class Release{
  final long code,size;final String name,notes,hash,raw;
  Release(JSONObject j)throws Exception{raw=j.toString();code=j.getLong("versionCode");size=j.getLong("size");name=j.getString("versionName");notes=j.optString("notes","Mejoras de PULSO");hash=j.getString("sha256").toLowerCase(Locale.ROOT);if(code<=0||size<=0||size>MAX_APK||!hash.matches("[a-f0-9]{64}")||name.length()>80||notes.length()>2000)throw new IOException("Información de actualización inválida");}
 }
 void check(boolean manual){
  if(!busy.compareAndSet(false,true)){if(manual)Toast.makeText(activity,"Ya se está consultando o descargando",Toast.LENGTH_SHORT).show();return;}
  lastAutomaticCheck=System.currentTimeMillis();
  if(isRequired())status("Comprobando versión…");
  new Thread(()->{
   try{
    Release r=new Release(new JSONObject(new String(readSmall(BASE+"pulso-update.json"),StandardCharsets.UTF_8)));PackageInfo p=installed();
    ui(()->{
     if(r.code<=version(p)){clearRequired();if(manual)message("PULSO al día","Versión instalada: "+p.versionName);}
     else {rememberRequired(r);status("");}
    });
   }catch(Exception e){ui(()->{if(isRequired())status("No se pudo comprobar la versión. Revisa la conexión y vuelve a intentar.");else if(manual)message("No se pudo comprobar","No hay un canal de actualización disponible o no hay conexión. No se modificó tu app.");});}
   finally{busy.set(false);ui(()->{if(isRequired())showGate();});}
  },"pulso-update-check").start();
 }
 private void download(Release r){
  if(!busy.compareAndSet(false,true))return;
  status("Descargando y verificando la actualización…");
  Toast.makeText(activity,"Descargando actualización…",Toast.LENGTH_SHORT).show();
  new Thread(()->{
   File dir=new File(activity.getCacheDir(),"updates");File part=new File(dir,"pulso-download.apk"),apk=new File(dir,"pulso.apk");
   try{
    if(!dir.exists()&&!dir.mkdirs())throw new IOException("No se pudo crear el archivo temporal");
    HttpURLConnection c=connect(APK);MessageDigest md=MessageDigest.getInstance("SHA-256");long total=0;
    try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(part)){
     byte[] b=new byte[16384];int n;while((n=in.read(b))!=-1){total+=n;if(total>r.size||total>MAX_APK)throw new IOException("Tamaño incorrecto");md.update(b,0,n);out.write(b,0,n);}
    }finally{c.disconnect();}
    if(total!=r.size||!hex(md.digest()).equals(r.hash))throw new IOException("El archivo no coincide con la versión publicada");
    PackageInfo candidate=activity.getPackageManager().getPackageArchiveInfo(part.getAbsolutePath(),signingFlags());
    PackageInfo current=installed();
    if(candidate==null||!activity.getPackageName().equals(candidate.packageName)||version(candidate)!=r.code||r.code<=version(current))throw new IOException("Paquete o versión incompatible");
    if(!signers(candidate).equals(signers(current)))throw new IOException("Firma diferente. La APK de prueba necesita una migración única; respalda y sincroniza tus datos antes de instalar la versión estable.");
    if(apk.exists()&&!apk.delete())throw new IOException("No se pudo reemplazar el archivo temporal");
    if(!part.renameTo(apk))throw new IOException("No se pudo preparar el instalador");
    ui(()->{status("Archivo verificado. Confirma la instalación de Android.");install();});
   }catch(Exception e){part.delete();String error=e.getMessage();ui(()->status("Actualización no instalada: "+(error==null?"No se pudo verificar el archivo.":error)+" Vuelve a intentar."));}
   finally{busy.set(false);ui(()->{if(isRequired())showGate();});}
  },"pulso-update-download").start();
 }
 private boolean samsung(){return "samsung".equalsIgnoreCase(Build.MANUFACTURER);}
 private void openSettings(String action,Uri data){
  try{Intent i=new Intent(action);if(data!=null)i.setData(data);activity.startActivity(i);}
  catch(Exception e){try{activity.startActivity(new Intent(Settings.ACTION_SETTINGS));}catch(Exception ignored){message("Ajustes","Abre Ajustes manualmente.");}}
 }
 void installationHelp(){
  new AlertDialog.Builder(activity).setTitle("Ayuda de instalación")
   .setMessage(samsung()?"Si Samsung impide instalar la APK, revisa Ajustes → Seguridad y privacidad → Bloqueador automático. Si decides desactivarlo, hazlo solo durante esta actualización firmada y vuelve a activarlo al terminar. Después autoriza PULSO como origen de instalación si hace falta.":"Autoriza únicamente PULSO como origen de instalación. Puedes retirar ese permiso al terminar.")
   .setPositiveButton("Permitir PULSO",(d,w)->openSettings(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())))
   .setNeutralButton("Seguridad",(d,w)->openSettings(Settings.ACTION_SECURITY_SETTINGS,null)).setNegativeButton("Volver",null).show();
 }
 void installerReturned(int result){
  if(isRequired()){status("Si Android no instaló la actualización, pulsa Ajustes y revisa los permisos de instalación o el Bloqueador automático de Samsung. No desinstales PULSO.");}
 }
 private void install(){
  if(!activity.getPackageManager().canRequestPackageInstalls()){installationHelp();return;}
  try{
   Intent i=new Intent(Intent.ACTION_VIEW);i.setDataAndType(Uri.parse("content://"+activity.getPackageName()+".updates/pulso.apk"),"application/vnd.android.package-archive");
   i.setClipData(ClipData.newRawUri("PULSO",i.getData()));i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);i.putExtra(Intent.EXTRA_RETURN_RESULT,true);
   activity.startActivityForResult(i,81);
  }catch(Exception e){status("Android impidió abrir el instalador. Revisa los ajustes.");installationHelp();}
 }
}

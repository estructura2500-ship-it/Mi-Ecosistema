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
 UpdateManager(MainActivity activity){this.activity=activity;}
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
  final long code,size;final String name,notes,hash;
  Release(JSONObject j)throws Exception{code=j.getLong("versionCode");size=j.getLong("size");name=j.getString("versionName");notes=j.optString("notes","Mejoras de PULSO");hash=j.getString("sha256").toLowerCase(Locale.ROOT);if(code<=0||size<=0||size>MAX_APK||!hash.matches("[a-f0-9]{64}")||name.length()>80||notes.length()>2000)throw new IOException("Información de actualización inválida");}
 }
 void check(boolean manual){
  if(activity.getPackageName().endsWith(".preview")){if(manual)message("PULSO Vista previa","Esta instalación es independiente de PULSO. La vista previa no usa su canal de actualizaciones.");return;}
  if(!busy.compareAndSet(false,true)){if(manual)Toast.makeText(activity,"Ya se está consultando o descargando",Toast.LENGTH_SHORT).show();return;}
  new Thread(()->{try{
   Release r=new Release(new JSONObject(new String(readSmall(BASE+"pulso-update.json"),StandardCharsets.UTF_8)));PackageInfo p=installed();
   if(r.code<=version(p)){if(manual)ui(()->message("PULSO al día","Versión instalada: "+p.versionName));}
   else ui(()->new AlertDialog.Builder(activity).setTitle("PULSO "+r.name+" disponible").setMessage(r.notes+"\n\nLa instalación requiere tu confirmación. Tus datos se conservan si la firma coincide. Los relojes flotantes se cerrarán durante la actualización.").setNegativeButton("Más tarde",null).setPositiveButton("Descargar",(d,w)->download(r)).show());
  }catch(Exception e){if(manual)ui(()->message("No se pudo comprobar","No hay un canal de actualización disponible o no hay conexión. No se modificó tu app."));}finally{busy.set(false);}},"pulso-update-check").start();
 }
 private void download(Release r){
  if(!busy.compareAndSet(false,true))return;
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
    ui(()->install());
   }catch(Exception e){part.delete();String error=e.getMessage();ui(()->message("Actualización no instalada",error==null?"No se pudo verificar el archivo.":error));}
   finally{busy.set(false);}
  },"pulso-update-download").start();
 }
 private void install(){
  if(!activity.getPackageManager().canRequestPackageInstalls()){
   new AlertDialog.Builder(activity).setTitle("Permiso de instalación").setMessage("Permite instalar apps desde PULSO en Ajustes. Después vuelve y pulsa Actualizar para comprobar y descargar la versión. Puedes retirar el permiso al finalizar.").setNegativeButton("Cancelar",null).setPositiveButton("Abrir Ajustes",(d,w)->{try{activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())));}catch(Exception e){message("Permiso no disponible","Abre los ajustes de instalación de apps desconocidas.");}}).show();return;
  }
  try{Intent i=new Intent(Intent.ACTION_VIEW);i.setDataAndType(Uri.parse("content://"+activity.getPackageName()+".updates/pulso.apk"),"application/vnd.android.package-archive");i.setClipData(ClipData.newRawUri("PULSO",i.getData()));i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);activity.startActivity(i);}catch(Exception e){message("No se pudo abrir el instalador","Vuelve a pulsar Actualizar.");}
 }
}

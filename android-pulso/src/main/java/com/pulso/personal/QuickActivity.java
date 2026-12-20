package com.pulso.personal;

import android.app.*;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.ArrayList;

public class QuickActivity extends Activity {
 MainActivity main;
 LinearLayout form;
 Spinner choice,mode,area;
 EditText name,minutes;
 CheckBox pin;
 Button start;
 JSONArray tasks,occasions,areas;
 ArrayList<String> labels=new ArrayList<>(),types=new ArrayList<>(),ids=new ArrayList<>();
 boolean submitted=false;
 TextView status;
 @Override public void onCreate(Bundle b){
  super.onCreate(b);
  main=MainActivity.current.get();
  JSONObject state=MainActivity.state;
  if(main==null||!main.ready||state==null||state.optBoolean("locked",false)){
   new AlertDialog.Builder(this).setTitle("Actividad rápida")
    .setMessage("Abre PULSO para recuperar tu sesión y mostrar tus actividades.")
    .setNegativeButton("Cancelar",(d,w)->finish())
    .setPositiveButton("Abrir PULSO",(d,w)->{
     startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("quickLaunch",true));finish();
    }).setOnCancelListener(d->finish()).show();
   return;
  }
  tasks=state.optJSONArray("tasks");occasions=state.optJSONArray("occasions");areas=state.optJSONArray("areas");
  form=new LinearLayout(this);form.setPadding(dp(20),dp(5),dp(20),dp(12));form.setOrientation(LinearLayout.VERTICAL);
  addLabel("Actividad");
  choice=new Spinner(this);
  addChoice("＋ Actividad ocasional nueva","new","");
  if(occasions!=null)for(int i=0;i<occasions.length();i++){
   JSONObject x=occasions.optJSONObject(i);if(x!=null)addChoice("Ocasional · "+x.optString("title"),"occasion",String.valueOf(i));
  }
  if(tasks!=null)for(int i=0;i<tasks.length();i++){
   JSONObject x=tasks.optJSONObject(i);if(x!=null&&!x.optBoolean("done"))addChoice("Plan · "+x.optString("title"),"task",x.optString("id"));
  }
  choice.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,labels));form.addView(choice);
  name=new EditText(this);name.setSingleLine(true);name.setHint("¿Qué estás haciendo?");name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(90)});form.addView(name);
  pin=new CheckBox(this);pin.setText("Guardar en mi lista de ocasionales");form.addView(pin);
  TextView areaLabel=addLabel("Área");
  area=new Spinner(this);ArrayList<String> areaList=new ArrayList<>();
  if(areas!=null)for(int i=0;i<areas.length();i++)areaList.add(areas.optString(i));
  if(areaList.isEmpty())areaList.add("Casa");
  area.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,areaList));form.addView(area);
  addLabel("Medir con");
  mode=new Spinner(this);mode.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,new String[]{"Temporizador","Cronómetro"}));form.addView(mode);
  TextView minLabel=addLabel("Mínimo en minutos");
  minutes=new EditText(this);minutes.setSingleLine(true);minutes.setInputType(InputType.TYPE_CLASS_NUMBER);minutes.setText("15");form.addView(minutes);
  status=new TextView(this);status.setTextColor(0xffa32336);form.addView(status);
  for(String activeKind:new String[]{"timer","stopwatch"}){
   JSONObject active=state.optJSONObject(activeKind);if(active==null)continue;
   TextView activeLabel=new TextView(this);activeLabel.setText("Reloj activo o pausado · "+active.optString("title","Actividad"));form.addView(activeLabel);
   Button saveClock=new Button(this);saveClock.setText("Guardar ese tiempo");form.addView(saveClock);
   saveClock.setOnClickListener(v->{
    try{JSONObject current=MainActivity.state==null?null:MainActivity.state.optJSONObject(activeKind);
     if(current==null){activeLabel.setVisibility(View.GONE);saveClock.setVisibility(View.GONE);return;}
     JSONObject command=new JSONObject().put("action","release-session").put("kind",activeKind).put("expectedClock",current.optString("stamp"));
     saveClock.setEnabled(false);
     main.sendQuick(command,reply->{saveClock.setEnabled(true);if(reply.optBoolean("ok")){activeLabel.setVisibility(View.GONE);saveClock.setVisibility(View.GONE);status.setText("Tiempo guardado. Ya puedes iniciar otra actividad.");}else status.setText(reply.optString("error","No se pudo guardar el reloj."));});
    }catch(Exception ex){status.setText("No se pudo guardar el reloj.");}
   });
  }

  choice.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
   public void onNothingSelected(android.widget.AdapterView<?> a){}
   public void onItemSelected(android.widget.AdapterView<?> a,View v,int position,long id){
    String type=types.get(position);boolean custom="new".equals(type),task="task".equals(type);
    name.setVisibility(custom?View.VISIBLE:View.GONE);pin.setVisibility(custom?View.VISIBLE:View.GONE);
    areaLabel.setVisibility(task?View.GONE:View.VISIBLE);area.setVisibility(task?View.GONE:View.VISIBLE);
    minLabel.setVisibility(task?View.GONE:View.VISIBLE);minutes.setVisibility(task?View.GONE:View.VISIBLE);
    if("occasion".equals(type)){JSONObject x=occasions.optJSONObject(Integer.parseInt(ids.get(position)));if(x!=null){int n=areaList.indexOf(x.optString("area"));if(n>=0)area.setSelection(n);}}
   }
  });
  ScrollView scroll=new ScrollView(this);scroll.addView(form);
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Actividad rápida").setView(scroll)
   .setNegativeButton("Cancelar",(d,w)->finish()).setPositiveButton("Iniciar",null).setOnCancelListener(d->finish()).create();
  dialog.setOnShowListener(d->{start=dialog.getButton(AlertDialog.BUTTON_POSITIVE);start.setOnClickListener(v->submit(dialog,areaList));});
  dialog.show();
 }
 int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 TextView addLabel(String text){TextView t=new TextView(this);t.setText(text);t.setPadding(0,dp(9),0,dp(2));form.addView(t);return t;}
 void addChoice(String label,String type,String id){labels.add(label);types.add(type);ids.add(id);}
 void submit(AlertDialog dialog,ArrayList<String> areaList){
  if(submitted)return;
  String type=types.get(choice.getSelectedItemPosition()),kind=mode.getSelectedItemPosition()==0?"timer":"stopwatch";
  try{
   JSONObject cmd=new JSONObject().put("kind",kind);
   if("task".equals(type))cmd.put("quickType","task").put("taskId",ids.get(choice.getSelectedItemPosition()));
   else {
    JSONObject existing="occasion".equals(type)?occasions.optJSONObject(Integer.parseInt(ids.get(choice.getSelectedItemPosition()))):null;
    String title=existing!=null?existing.optString("title"):name.getText().toString().trim();
    if(title.isEmpty()){status.setText("Escribe el nombre de la actividad.");return;}
    String value=minutes.getText().toString().trim();int mins=value.isEmpty()?0:Integer.parseInt(value);
    if(mins<0||mins>1440||("timer".equals(kind)&&mins<1)){status.setText("Indica entre 1 y 1440 minutos para el temporizador.");return;}
    cmd.put("quickType","occasion").put("title",title).put("area",areaList.get(area.getSelectedItemPosition())).put("minutes",mins).put("pin",existing!=null||pin.isChecked());
   }
   submitted=true;start.setEnabled(false);status.setText("Iniciando…");
   main.sendQuick(cmd,reply->{
    if(isFinishing()||isDestroyed())return;
    submitted=false;start.setEnabled(true);
    if(!reply.optBoolean("ok")){status.setText(reply.optString("error","No se pudo iniciar."));return;}
    if(Settings.canDrawOverlays(this)&&!ClockService.running)main.startOverlay();
    else if(!Settings.canDrawOverlays(this))Toast.makeText(this,"Activa los relojes flotantes desde PULSO para ver el reloj sobre otras apps.",Toast.LENGTH_LONG).show();
    dialog.dismiss();finish();
   });
  }catch(Exception e){status.setText("Revisa los datos e inténtalo de nuevo.");}
 }
}

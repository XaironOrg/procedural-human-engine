# Construit l'index de production a partir des donnees CC BY 4.0 de MoveKit (aucune video, aucune image).
import json,csv,collections,html,os
R=os.path.dirname(os.path.abspath(__file__))
src=json.load(open(R+'/source/exercises.json'))['exercises'];fr=json.load(open(R+'/source/fr.json'))
fx=fr['exercises']
if isinstance(fx,list): fx={x.get('slug') or x.get('id'):x for x in fx}
def nom(e):
    v=fx.get(e['slug']) or fx.get(e['id'])
    return v if isinstance(v,str) else (v or {}).get('name','')
tr=lambda k,l:', '.join(fr[k].get(x,x) for x in (l or []))
LIBRE={'Bodyweight','Dumbbell','Barbell','Bench','Kettlebell','Weight Plate','Squat Rack'}
SIMPLE=LIBRE|{'Pull-up Bar','Dip Bars','Box','Chair','Wall','Pole','Dowel','Towel','Backpack','Medicine Ball','Stability Ball','Foam Roller','Slider','Landmine'}
DYN={'Plyometric','Cardio','Stretch','Mobility','Rotation','Carry'}
def lot(e):
    q=set(e['equipment'])
    if set(e['movementPattern'])&DYN: return 4
    if q<=LIBRE: return 1
    if q<=SIMPLE: return 2
    return 3
L=[]
for e in src:
    L.append(dict(id=e['id'],nom_fr=nom(e),nom_en=e['name'],materiel=tr('equipment',e['equipment']),muscles_principaux=tr('muscles',e['primaryMuscles']),muscles_secondaires=tr('muscles',e['secondaryMuscles']),mouvement=tr('movementPatterns',e['movementPattern']),niveau=fr['difficulties'].get(e['difficulty'],e['difficulty']),un_cote='oui' if e['isUnilateral'] else 'non',lot=lot(e),statut='Prototype' if e['slug']=='barbell-bench-press' else 'A faire',cle=e['slug']))
L.sort(key=lambda r:(r['lot'],r['mouvement'],r['materiel'],r['nom_fr']))
with open(R+'/index-exercices.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,L[0].keys(),delimiter=';');w.writeheader();w.writerows(L)
print(len(L),'sans nom FR',sum(not r['nom_fr'] for r in L),'cles uniques',len({r['cle'] for r in L}),'sans muscle',sum(not r['muscles_principaux'] for r in L),'sans materiel',sum(not r['materiel'] for r in L))
print('lots',collections.Counter(r['lot'] for r in L));print('statut',collections.Counter(r['statut'] for r in L))
print('familles',len({(r['mouvement'],r['materiel'],r['muscles_principaux']) for r in L}))
D=json.dumps([[r[k] for k in('nom_fr','nom_en','materiel','muscles_principaux','muscles_secondaires','mouvement','niveau','lot','statut')] for r in L],ensure_ascii=False).replace('<','\\u003c')
open(R+'/index-exercices.html','w',encoding='utf-8').write('''<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Index des exercices</title>
<style>:root{color-scheme:light dark}body{font:16px/1.45 system-ui,sans-serif;margin:0;padding:24px;max-width:1300px;margin:auto}h1{font-size:24px;margin:0 0 4px}p{margin:0 0 16px}form{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 12px}label{display:grid;gap:3px;font-size:13px}input,select{font:inherit;padding:8px;min-width:150px;max-width:100%;box-sizing:border-box}.t{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid #8885}th{font-size:13px}small{opacity:.75;display:block}footer{margin-top:20px;font-size:13px}</style>
<h1>Index des exercices</h1><p id="n" aria-live="polite"></p>
<form onsubmit="return false"><label>Rechercher<input id="q" type="search" placeholder="squat, biceps, banc"></label><label>Matériel<select id="m"></select></label><label>Muscle principal<select id="u"></select></label><label>Lot<select id="l"><option value="">Tous</option><option value="1">1 : poids libres et sol</option><option value="2">2 : petit matériel</option><option value="3">3 : machines, poulies, sangles</option><option value="4">4 : sauts, cardio, étirements</option></select></label></form>
<div class="t"><table><thead><tr><th>Exercice<th>Matériel<th>Muscles principaux<th>Secondaires<th>Mouvement<th>Niveau<th>Lot<th>Statut</thead><tbody id="b"></tbody></table></div>
<footer>Exercise data by <a href="https://movekit.com">MoveKit</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Données modifiées : tri, lots et statuts ajoutés. Aucune vidéo ni image MoveKit ici.</footer>
<script>const D='''+D+''';const $=i=>document.getElementById(i),N=s=>s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
for(const[i,c]of[['m',2],['u',3]]){$(i).append(new Option('Tous',''));[...new Set(D.flatMap(r=>r[c].split(', ')))].sort((a,b)=>a.localeCompare(b,'fr')).forEach(v=>$(i).append(new Option(v,v)))}
function go(){const q=N($('q').value).split(/\\s+/).filter(Boolean),m=$('m').value,u=$('u').value,l=$('l').value;const R=D.filter(r=>(!m||r[2].split(', ').includes(m))&&(!u||r[3].split(', ').includes(u))&&(!l||r[7]==l)&&q.every(x=>N(r.join(' ')).includes(x)));$('n').textContent=R.length+' exercices affichés sur '+D.length;$('b').replaceChildren(...R.map(r=>{const t=document.createElement('tr');r.forEach((v,i)=>{if(i==1)return;const d=document.createElement('td');d.textContent=v;if(!i){const s=document.createElement('small');s.textContent=r[1];d.append(s)}t.append(d)});return t}))}
for(const i of'qmul')$(i).addEventListener('input',go);go()</script></html>''')

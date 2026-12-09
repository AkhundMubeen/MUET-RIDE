"""Build the MUET overview from an OSM API XML export (stdlib only).

Usage: python scripts/build-campus-map.py /path/to/muet.osm
See public/maps/README.md for the source extent, attribution and licence.
"""
import sys, math, json
from pathlib import Path
from xml.etree import ElementTree as E
from xml.sax.saxutils import escape
from collections import defaultdict

root = Path(__file__).resolve().parents[1]
west, south, east, north = 68.240, 25.389, 68.274, 25.424
def merc(y):
    return math.degrees(math.asinh(math.tan(math.radians(y))))
width, height = 1500, round(1500 * (merc(north)-merc(south)) / (east-west))
def project(p):
    x,y=p
    return ((x-west)/(east-west)*width, (merc(north)-merc(y))/(merc(north)-merc(south))*height)
def point(p):
    x,y=project(p)
    return f'{x:.1f},{y:.1f}'

data=E.parse(sys.argv[1]).getroot()
nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in data.findall('node')}
paths=defaultdict(list)
features=[]
labels=[]
for way in data.findall('way'):
    tags={t.get('k'):t.get('v') for t in way.findall('tag')}
    coords=[nodes[n.get('ref')] for n in way.findall('nd') if n.get('ref') in nodes]
    if len(coords)<2: continue
    closed=coords[0]==coords[-1] and len(coords)>=4
    h=tags.get('highway')
    if h: kind='major' if h in ('motorway','trunk','primary','secondary','tertiary','motorway_link','trunk_link') else 'path' if h in ('path','footway','steps','track','cycleway') else 'road'
    elif closed and tags.get('building'): kind='building'
    elif closed and (tags.get('natural')=='water' or 'water' in tags): kind='water'
    elif closed and (tags.get('amenity') in ('university','college','school') or tags.get('landuse')=='education'): kind='campus'
    elif closed and ('leisure' in tags or tags.get('landuse') in ('grass','forest','recreation_ground','meadow')): kind='green'
    else: continue
    area=kind in ('building','green','water','campus')
    d='M'+' '.join(map(point,coords[:-1] if area else coords))+('Z' if area else '')
    paths[kind].append(d)
    name=tags.get('name:en') or tags.get('name')
    props={'class':kind}
    if name: props['name']=name
    features.append({'type':'Feature','properties':props,'geometry':{'type':'Polygon' if area else 'LineString','coordinates':[coords] if area else coords}})
    if name and name in ('Central Libaray MUET','Department of Software Engineering','Mehran University of Engineering and Technology Jamshoro','University of Sindh','Sindhology Museum'):
        a=coords[:-1] if area else coords
        p=(sum(x for x,y in a)/len(a),sum(y for x,y in a)/len(a))
        label={'Mehran University of Engineering and Technology Jamshoro':'MUET','Central Libaray MUET':'Central Library','Department of Software Engineering':'Software Engineering'}.get(name,name)
        labels.append((label,p))

svg=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" preserveAspectRatio="none" role="img"><title>MUET and Jamshoro campus street map</title><desc>Map data © OpenStreetMap contributors, ODbL 1.0.</desc>', '<rect width="100%" height="100%" fill="#eeeae0"/>']
styles=[('campus','fill="#f4ebd5"'),('green','fill="#c2d9b7"'),('water','fill="#a5d0df"'),('building','fill="#d8c9bb" stroke="#bfafa1" stroke-width="0.7"'),('path','fill="none" stroke="#ceaf95" stroke-width="1.3" stroke-dasharray="4 2"'),('road','fill="none" stroke="#c4bab0" stroke-width="4.5"'),('road','fill="none" stroke="#fffdf8" stroke-width="3"'),('major','fill="none" stroke="#caad74" stroke-width="8"'),('major','fill="none" stroke="#ffe0a0" stroke-width="6"')]
for kind,style in styles:
    if paths[kind]:svg.append(f'<g {style} stroke-linejoin="round" stroke-linecap="round">'+''.join('<path d="'+p+'"/>' for p in paths[kind])+'</g>')
for label,p in labels:
    x,y=project(p)
    if 0<x<width and 0<y<height:
        svg.append(f'<text x="{x:.1f}" y="{y:.1f}" font-family="sans-serif" font-size="{20 if label=="MUET" else 15}" font-weight="600" text-anchor="middle" fill="#51463d" stroke="#fff9eb" stroke-width="3" paint-order="stroke">{escape(label)}</text>')
svg.append('</svg>')
(root/'src/assets/campus-streets.svg').write_text('\n'.join(svg)+'\n')
(root/'public/maps/muet-campus.geojson').write_text(json.dumps({'type':'FeatureCollection','attribution':'© OpenStreetMap contributors','license':'https://opendatacommons.org/licenses/odbl/1-0/','features':features},ensure_ascii=False,separators=(',',':'))+'\n')
print(len(features),'ways,',len(labels),'place labels')

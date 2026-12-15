import * as THREE from 'three';
import { stage, randomSequence, ease, TAU } from '../shared/stage.js';

const center = 6.13;
const radius = 5.44;
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
let active;

// Combine the static hand-built shapes into just two draws: stained wood and snow,
// and a separate unlit layer for the warm light coming through the windowpanes.
function sculpture(root) {
    const solid = [], luminous = [];
    function shape(geometry, color, x, y, z, rx = 0, ry = 0, rz = 0, lit = false) {
        const data = lit ? luminous : solid;
        const paint = color.isColor ? color : new THREE.Color(color);
        geometry.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
        const { position, normal, color: tints } = geometry.attributes;
        for (let i = 0; i < (geometry.index?.count ?? position.count); i++) {
            const v = geometry.index ? geometry.index.getX(i) : i;
            data.push(position.getX(v), position.getY(v), position.getZ(v),
                normal.getX(v), normal.getY(v), normal.getZ(v),
                tints ? tints.getX(v) : paint.r, tints ? tints.getY(v) : paint.g, tints ? tints.getZ(v) : paint.b);
        }
        geometry.dispose();
    }
    function box(c, x, y, z, w, h, d, tilt = 0, yaw = 0, lit = false) {
        shape(new THREE.BoxGeometry(w, h, d), c, x, y, z, 0, yaw, tilt, lit);
    }
    function oval(c, x, y, z, w, h, d, lit = false) {
        shape(new THREE.SphereGeometry(1, 10, 7).scale(w, h, d), c, x, y, z, 0, 0, 0, lit);
    }
    function finish() {
        for (const data of [solid, luminous]) {
            const geometry = new THREE.BufferGeometry();
            const attributes = new THREE.InterleavedBuffer(new Float32Array(data), 9);
            ['position', 'normal', 'color'].forEach((name, index) =>
                geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(attributes, 3, index * 3)));
            const material = data === solid
                ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
                : new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
            root.add(new THREE.Mesh(geometry, material));
        }
    }
    return { shape, box, oval, finish };
}

const normalVertex = `
    varying vec3 vNormal, vEye, vLocal;
    void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vNormal = normalMatrix * normal;
        vEye = -view.xyz;
        vLocal = position;
        gl_Position = projectionMatrix * view;
    }`;

function glass(root) {
    const geometry = new THREE.SphereGeometry(radius, 112, 72, 0, TAU, 0, Math.acos((2.43 - center) / radius));
    const shell = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        ...additive, vertexShader: normalVertex,
        fragmentShader: `
            varying vec3 vNormal, vEye;
            // Softboxes reflected in the curved surface, in camera space.
            float strip(float x, float width) {
                float t = x / width;
                return exp(-t*t);
            }
            void main() {
                vec3 N = normalize(vNormal), V = normalize(vEye);
                float mu = clamp(dot(N, V), 0., 1.);
                float f = 1. - mu;
                float a = atan(N.y, N.x);
                float soft = strip(a-2.31,.48) + .7*strip(a-.48,.55) + .35*strip(a+1.82,.8);
                float fresnel = f*f*f;
                vec3 silver = vec3(.53,.79,1.);
                vec3 rim = vec3(.15,.38,.81) * (.012 + .23*fresnel) * (.54+soft);
                rim += silver * (.14 + soft) * (1.35*strip(mu,.115) + .38*strip(mu-.196,.028));
                rim += vec3(.22,.45,.79)*strip(mu-.285,.074)*(.23+soft);
                float band = strip(mu-.49,.049) * strip(a-2.31,.237);
                band += strip(mu-.54,.12) * strip(a-2.38,.37) * .21;
                band += strip(mu-.607,.017) * strip(a-2.59,.17) * .45;
                band += strip(mu-.355,.028) * strip(a-.35,.345) * .75;
                band += strip(mu-.46,.084) * strip(a-.67,.18) * .26;
                band += strip(mu-.405,.019) * strip(a+2.67,.19) * .46;
                band += strip(mu-.55,.15) * strip(a-1.36,.65) * .054;
                vec3 reflection = silver * band * .81;
                reflection += vec3(1.,.48,.15)*strip(mu-.365,.12)*strip(a+1.39,.92)*.29;
                gl_FragColor = vec4(rim + reflection, 1.0);
            }`
    }));
    shell.position.y = center;
    shell.renderOrder = 8;
    root.add(shell);
}

// Turned walnut with two polished bevels and an inlaid gilt frieze.
function plinth(root) {
    const wood = [[0,-.23],[4.07,-.23],[4.26,-.16],[4.39,-.025],[4.39,.12],[4.32,.25],
        [4.08,.34],[3.92,.49],[3.79,.68],[3.79,1.39],[3.9,1.55],[4.12,1.67],[4.23,1.85],
        [4.22,1.96],[4.08,2.08],[4.18,2.19],[4.18,2.32],[4.07,2.46],[0,2.46]];
    const frame = new THREE.Mesh(new THREE.LatheGeometry(wood.map(p => new THREE.Vector2(...p)), 144),
        new THREE.ShaderMaterial({
            vertexShader: normalVertex,
            fragmentShader: `
                varying vec3 vNormal, vEye, vLocal;
                float bell(float d, float w) { return exp(-d*d/(w*w)); }
                void main() {
                    vec3 n = normalize(vNormal), v = normalize(vEye);
                    float y = vLocal.y;
                    float a = atan(vLocal.x, vLocal.z);
                    float slope = n.y;
                    float wave = y*55.+sin(4.*a+y*2.)*2.8+sin(a*9.-y)*1.6;
                    float grain = .69+.19*sin(wave)+.1*sin(wave*2.35)+.05*sin(wave*4.05);
                    float s = reflect(-v,n).x;
                    float spec = .39*bell(s+.68,.23)+.74*bell(s-.42,.11)+.9*bell(s+.31,.14);
                    float sky = .48 + .44*slope + .2*n.x;
                    float gleam = bell(slope-.42,.31);
                    vec3 walnut = vec3(.112,.038,.019) * (.42+sky+gleam*.33) * grain;
                    walnut += vec3(.082,.038,.021)*spec*(.16+gleam*.8);
                    vec3 gold = vec3(1.,.49,.112)*(.097+.17*sky+.27*spec+.45*gleam);
                    gold += vec3(.52,.39,.26)*spec*spec;
                    float bands = step(abs(y-.22),.054)+step(abs(y-.58),.031)+step(abs(y-1.47),.031)
                                + step(abs(y-1.85),.067)+step(abs(y-2.28),.052);
                    vec2 p = vec2(fract(a*7.639437+.5)-.5, (y-1.035)*1.2);
                    vec2 q = abs(p);
                    float diamond = step(q.x+q.y*.65,.049);
                    if (mod(floor(a*7.639437+.5), 2.)<.5) {
                        diamond = step(q.x+q.y*.692,.234)*step(q.x*q.y,.0064);
                        diamond = max(diamond,step(abs(q.x-q.y),.016)*step(q.x+q.y,.277));
                    }
                    bands += diamond + step(abs(abs(y-1.034)-.34),.011);
                    gl_FragColor = vec4(mix(walnut, gold, min(1.,bands)), 1.);
                }`
        }));
    root.add(frame);
}

function snowHeight(x,z) {
    const r = Math.hypot(x,z) / 3.96;
    return 3.11 - .68 * r ** 5 + (.12 * Math.sin(x * 1.4) * Math.cos(z * 1.3)
        + .17 * Math.cos(z * 1.8 + x) - .09 * z) * (1 - r ** 6);
}

function landscape({ shape, oval }, random) {
    const snow = new THREE.BufferGeometry();
    const rings = 31, segments = 112, positions = [], colors = [], indices = [];
    for (let i = 0; i <= rings; i++) {
        for (let j = 0; j < segments; j++) {
            const r = i / rings, a = j * TAU / segments;
            const x = Math.cos(a) * r * 3.96, z = Math.sin(a) * r * 3.96;
            const y = snowHeight(x,z);
            const k = i * segments + j, b = i * segments + (j + 1) % segments;
            positions.push(x, y, z);
            const shadow = .91 - .42 * Math.exp(-((x - 1.72) ** 2 + z * z) * .32)
                - .45 * Math.exp(-((x + 1.26) ** 2 + z * z) * .38)
                - .37 * Math.exp(-((x - 1.72) ** 2 + (z - 1.91) ** 2) * 1.6);
            colors.push(.45 * shadow, .62 * shadow, .91*shadow);
            if (i < rings) indices.push(k, b, b + segments, k, b + segments, k + segments);
        }
    }
    snow.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    snow.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    snow.setIndex(indices);
    snow.computeVertexNormals();
    shape(snow, 0xffffff, 0, 0, 0);
    for (let i = 0; i < 18; i++) {
        const angle = random() * TAU;
        oval(0xd1e4ff, Math.cos(angle)*3.36, 2.61, Math.sin(angle)*3.36,
            .41+random()*.26, .15+random()*.23, .34+random()*.18);
    }
    for (let i = 0; i < 4; i++) {
        const x = -.57 + i * .222, z = 2.13 + i * .305;
        oval(0x6a7a8e,x,snowHeight(x,z)-.021,z,.249,.071,.135);
    }
}

const ember = new THREE.Color(1.85, .732, .101);
const ivory = 0xebf4ff;

function lodge(root, lights, random) {
    const cabin = new THREE.Group();
    cabin.position.set(-1.34, 2.93, -.18);
    cabin.rotation.y = .34;
    root.add(cabin);
    const { shape, box, oval, finish } = sculpture(cabin);
    const wood = 0x97351d, timber = 0x4a1a14, caramel = 0xd77c38;
    const angle = .823;
    // Hand-hewn siding and crossed timber gables.
    for (let i = 0; i < 17; i++) {
        const y = .115 + i * .215;
        const w = 3 - Math.max(0,y-2) * 2 / Math.tan(angle);
        box(i % 2 ? wood : 0xb44820, 0, y, 0, w, .205, 2.26);
    }
    for (const s of [-1,1]) {
        const rise = Math.tan(angle) * .89;
        box(timber, s*.89, 3.61-rise, 0, 2.72,.25,2.98,-s*angle);
        box(ivory, s*.89, 3.83-rise, 0, 2.79,.255,3.05,-s*angle);
        for (let i = 0; i < 15; i++) {
            const t = (i + .5) / 15;
            const x = 1.86 * t;
            for (const k of [-1,1]) {
                oval(ivory, s*x, 3.98-x*Math.tan(angle), k*1.506,.165,.12+random()*.093,.124);
                if (k > 0 && i % 2) {
                    lights.push([s*x,3.535-x*Math.tan(angle),1.518, 23, 1.08, 0]);
                }
            }
            oval(ivory, s*1.865, 1.91, 3*t-1.5, .137,.15+random()*.09,.17);
        }
        for (const side of [-1,1]) {
            box(caramel, s*.91, 3.595-rise, side*1.498,2.7,.074,.036,-s*angle);
            box(timber,s*1.45,1,side*1.09,.151,2,.172);
        }
        box(timber,0,1.905,1.16*s,3.02,.102,.123);
    }
    for (let i=0; i<13; i++) oval(ivory,0,3.916,(i-6)*.235,.226,.156,.235);
    box(0x733725,-.884,3.36,-.29,.58,1.71,.531);
    for (let i=0; i<6; i++) box(0xbc6843,-.884,3+i*.207,-.29,.596,.021,.548);
    box(timber,-.884,4.145,-.29,.742,.2,.69);
    box(ivory,-.884,4.28,-.29,.765,.14,.716);
    oval(ivory,-.884,4.36,-.29,.368,.124,.365);

    // Recessed casements on all four walls so the back is finished when orbiting.
    function pane(x, y, z, yaw, w, h) {
        const frame = (c, dx, dy, dz, width, height, lit=false) => {
            const cx = x + Math.cos(yaw)*dx + Math.sin(yaw)*dz;
            const cz = z - Math.sin(yaw)*dx + Math.cos(yaw)*dz;
            box(c,cx,y+dy,cz,width,height,.055,0,yaw,lit);
        };
        frame(timber,0,0,.032,w+.186,h+.192);
        frame(ember,0,0,.068,w,h,true);
        frame(timber,0,0,.115,.057,h);
        frame(timber,0,.044,.116,w,.065);
        frame(caramel,0,-h*.5-.058,.10,w+.252,.111);
        frame(ivory,0,-h*.5,.145,w+.213,.075);
    }
    for (const side of [-1,1]) {
        pane(.981*side,1.119,1.132,0,.574,.74);
        pane(.782*side,1.119,-1.132,Math.PI,.712,.877);
        for (const z of [-.5,.5]) pane(side*1.5,1.119,z,side*Math.PI/2,.517,.798);
        for (const [r,z,c] of [[.436,1.149,timber],[.365,1.197,caramel],[.313,1.233,ember]]) {
            shape(new THREE.CylinderGeometry(r,r,.088,28),c,0,2.55,side*z,Math.PI/2,0,0,c===ember);
        }
        box(timber,0,2.55,side*1.285,.048,.64,.038);
        box(timber,0,2.55,side*1.285,.64,.048,.038);
    }
    box(timber,0,.903,1.192,1.012,1.754,.151);
    box(0x285044,0,.835,1.289,.824,1.684,.088);
    pane(0,1.151,1.34,0,.45,.496);
    oval(0xffc265,.271,.67,1.368,.069,.069,.069,true);
    for (let i=0; i<3; i++) {
        box(timber,0,.083-i*.123,1.56+i*.24,1.219,.424,.482);
        box(ivory,0,.314-i*.123,1.56+i*.24,1.246,.063,.479);
    }
    finish();
    return cabin;
}

function fir(model, x, y, z, size, random, festive = false) {
    const { shape } = model;
    shape(new THREE.CylinderGeometry(.128,.241,1,9),0x594339,x,y+.2,z);
    const count = festive ? 8 : 5;
    for (let i=0; i<count; i++) {
        const f = i/count;
        const radius = (.31-.257*f)*size;
        const h = size*(.35-.154*f);
        const base = y+size*(.07+.81*f);
        for (const snow of [false,true]) {
            const r = radius*(snow ? (festive ? .915 : .936) : 1);
            const branches = new THREE.ConeGeometry(r,h*(snow ? .87 : 1),32,3);
            const points = branches.attributes.position;
            for (let j=0; j<points.count; j++) {
                const angle = Math.atan2(points.getX(j),points.getZ(j));
                const stripe = Math.sin(11*angle+i*4.8)*.5 + Math.cos(7*angle)*.5;
                const fraction = Math.hypot(points.getX(j),points.getZ(j))/r;
                const scale = 1 + stripe*.16*fraction;
                points.setXYZ(j,points.getX(j)*scale,points.getY(j)-r*fraction*fraction*(.063+.14*stripe),
                    points.getZ(j)*scale);
            }
            branches.computeVertexNormals();
            const tint = festive ? (snow ? 0x829f9e : 0x124538) : (snow ? 0xb2cce8 : 0x154257);
            shape(branches,tint,x,base+h*(snow ? .603 : .5),z);
        }
    }
}

function christmas(model, lights, random, density) {
    const x = 1.68, y = 3.12, z = .19, size = 5.57;
    fir(model,x,y,z,size,random,true);
    for (let i=0; i<822*density; i++) {
        const t = random();
        const angle = t*TAU*6.14 + (i%3 ? .41*random() : TAU*random());
        const r = (.303*(1-t)+.032)*size*(.864+.193*random());
        const h = y+.29+size*.91*t;
        const px = x+Math.cos(angle)*r, pz = z+Math.sin(angle)*r;
        if (i%21===0) model.oval(i%2 ? 0xf6b442 : 0xdb1f24,px,h,pz,.089,.095,.089);
        lights.push([px,h,pz, i%13 ? 8+random()*12 : 29, .34+random()*.96, i%7===0 ? 1 : 0]);
    }
    const star = new THREE.Shape();
    for (let i=0; i<=10; i++) {
        const r = i%2 ? .221 : .491, a = i*TAU/10;
        const u = Math.sin(a)*r, v = Math.cos(a)*r;
        if (i) star.lineTo(u,v); else star.moveTo(u,v);
    }
    const top = y+size+.205;
    model.shape(new THREE.ExtrudeGeometry(star,{ depth:.095, bevelThickness:.041, bevelSize:.024,bevelSegments:1 }),
        new THREE.Color(1.26,.52,.04),x,top,z,0,-.21,0,true);
    lights.push([x,top,z+.203,86,1.22,0],[x,top,z-.22,86,1.22,0]);
    for (const [px,pz,s,c] of [[1.55,1.81,.72,0xa80c1f],[2.31,1.58,.592,0xd47a14],[1.02,2.28,.412,0x185c5a]]) {
        const py = snowHeight(px,pz)+s*.5-.042;
        model.box(c,px,py,pz,s,s,s);
        model.box(0xfbc368,px,py,pz,.106,s+.031,s+.031);
        model.box(0xfbc368,px,py,pz,s+.031,s+.03,.102);
        for (const k of [-1,1]) model.oval(0xffce42,px+k*.093,py+s*.5+.073,pz,.127,.075,.08);
    }
}

function particles(parent, rows, uniforms, vertex, fragment) {
    const geometry = new THREE.BufferGeometry();
    const data = new THREE.InterleavedBuffer(new Float32Array(rows.flat()),6);
    geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(data,3,0));
    geometry.setAttribute('detail',new THREE.InterleavedBufferAttribute(data,3,3));
    const system = new THREE.Points(geometry,new THREE.ShaderMaterial({
        ...additive, uniforms,
        vertexShader: `
            uniform float uTime, uScale, age, spin;
            attribute vec3 detail;
            varying vec3 tint;
            void main() {
                vec3 p = position;
                float size = detail.x;
                ` + vertex + `
                vec4 view = modelViewMatrix * vec4(p,1.);
                gl_Position = projectionMatrix * view;
                gl_PointSize = max(1.,size * uScale * 23. / max(1.,-view.z));
            }`,
        fragmentShader: `
            varying vec3 tint;
            void main() {
                vec2 p = gl_PointCoord * 2. - 1.;
                float d = dot(p,p);
                if (d > 1.) discard;
                ` + fragment + `
            }`
    }));
    system.frustumCulled = false;
    parent.add(system);
}

function fairyLights(parent, lights, uniforms) {
    particles(parent,lights,uniforms,`
        float shimmer = .86+.17*sin(p.x*23.+p.y*11.+uTime*(1.67+fract(p.z)*2.));
        tint = mix(vec3(1.,.374,.043),vec3(1.,.787,.44),detail.z)*shimmer*detail.y;
    `,`
        float glow = exp(-d*5.)*.24+exp(-d*26.)*.64;
        float star = exp(-abs(p.x*p.y)*251.)*exp(-d*6.)*.37;
        gl_FragColor = vec4(tint*(glow+star)+(tint+.65)*exp(-d*119.)*1.6,1.);
    `);
}

function weather({tree, density, uniforms}, cabin, random) {
    const snow = [], smoke = [];
    const motion = {...uniforms,age:{value:8},spin:{value:0}};
    for (let i=0; i<1400*density; i++) {
        snow.push([random()*TAU,random(),random(),3.9+9*random()**3,random(),i < 524*density ? 0 : 1]);
    }
    // Fixed polar coordinates plus a shared angular impulse keep every flake inside
    // the sphere. The first cloud falls continuously. The rest lift off the drifts.
    particles(tree,snow,motion,`
        float seed = detail.y;
        float wind = smoothstep(0.,.56,age)*(1.-smoothstep(2.1,7.2,age));
        float a = position.x + .081*uTime + spin*(.64+seed*.65);
        float r = sqrt(position.y)*5.13;
        r *= .96 + sin(uTime*.82+position.z*45.)*.034;
        r *= 1. - wind*(.12+.15*sin(3.*age+seed*6.28));
        float ceiling = sqrt(max(.0,28.09-r*r));
        float bottom = max(2.79,6.13-ceiling);
        float top = 6.13+ceiling;
        float f = fract(position.z-uTime*(.036+seed*.059));
        float fade = smoothstep(0.,.086,f)*(1.-smoothstep(.93,1.,f));
        if (detail.z>.5) {
            float lift = smoothstep(.61*seed,.98+seed*1.63,age);
            float fall = smoothstep(1.76+seed,5.55+seed*1.74,age);
            f = lift*(1.-fall)*(.33+position.z*.66);
            fade = smoothstep(.0,.15,f)*(.45+seed*.56);
        }
        p = vec3(cos(a)*r,mix(bottom,top,f),sin(a)*r);
        tint = vec3(.67,.834,1.)*fade*(.267+seed*.76);
    `,`
        gl_FragColor = vec4(tint*(exp(-d*6.)*1.29+.112*exp(-d*3.)),1.);
    `);
    for (let i=0; i<53*density; i++) smoke.push([-.884,4.34,-.29,12+random()*18,random(),random()]);
    particles(cabin,smoke,uniforms,`
        float t = fract(detail.y+uTime*.244);
        p.y += t*2.92;
        p.x += t*(sin(t*7.-uTime*1.68)*.362+detail.z-.37);
        p.z += (detail.z-.5)*.82*t;
        size *= .76+2.13*t;
        tint=vec3(.4,.54,.78)*(1.-t)*.164;
    `,`
        gl_FragColor=vec4(tint*exp(-d*4.),1.);
    `);
    return motion;
}

function sky({ scene, uniforms, density }, random) {
    scene.background = new THREE.Color('#040814');
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
        uniforms, depthWrite:false,
        vertexShader: `
            varying vec2 vUv;
            void main(){
                vUv = position.xy;
                gl_Position = vec4(position.xy, .9998, 1.);
            }`,
        fragmentShader: `
            uniform float uAspect;
            varying vec2 vUv;
            void main() {
                vec2 p = vec2(vUv.x*uAspect, vUv.y-.19);
                float d = dot(p,p);
                vec3 light = vec3(.005,.0075,.015) + vec3(.009,.041,.122)*exp(-d*2.89);
                light += vec3(.027,.093,.22)*exp(-d*8.);
                gl_FragColor = vec4(light,1.);
            }`
    }));
    sky.frustumCulled = false;
    scene.add(sky);
    const motes=[];
    for(let i=0;i<1390*density;i++){
        const theta=random()*TAU;
        motes.push([Math.cos(theta)*19,random()*28-9,Math.sin(theta)*19,
            i%10===0 ? 33+random()*68 : 4+random()*13,random(),random()]);
    }
    particles(scene,motes,uniforms,`
        p.y += sin(uTime*.25+detail.y*6.)*.41;
        tint = mix(vec3(.17,.46,1.),vec3(1.,.508,.124),step(.73,detail.z))*
            (.54+.3*sin(uTime+detail.y*213.))*detail.y;
        tint *= size>26. ? .064 : .52;
    `,`
        gl_FragColor = vec4(tint*exp(-d*4.9),1.);
    `);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(25,25),new THREE.ShaderMaterial({
        ...additive, vertexShader: normalVertex,fragmentShader: `
            varying vec3 vLocal;
            void main() {
                float r = length(vLocal.xy);
                float g = r-4.05;
                vec3 light = vec3(.015,.048,.104)*exp(-.127*g*g)+vec3(.148,.065,.018)*exp(-1.7*g*g);
                gl_FragColor = vec4(light,1.);
            }`
    }));
    floor.rotation.x = -Math.PI/2;
    scene.add(floor);
    return floor;
}

function motionSensor(signal, shake) {
    const sensor = window.DeviceMotionEvent;
    if (!sensor || !window.isSecureContext) return;
    let previous, last = -Infinity, requested = false;
    function detect(event) {
        const sample = event.accelerationIncludingGravity ?? event.acceleration;
        if (!sample || document.hidden) return;
        const { x,y,z } = sample;
        if (![x,y,z].every(Number.isFinite)) return;
        const now = performance.now();
        if (previous && now-previous.time<220 && now-last>7400 &&
            Math.hypot(x-previous.x,y-previous.y,z-previous.z)>15.5) {
            last = now;
            shake();
        }
        previous = {x,y,z,time:now};
    }
    function listen() {
        if (!signal.aborted) window.addEventListener('devicemotion', detect, { signal, passive:true });
    }
    if (typeof sensor.requestPermission !== 'function') {
        listen();
        return;
    }
    // iOS allows this prompt only during a direct user gesture. Manual shake
    // always runs, including when the device declines or lacks this permission.
    return async () => {
        if (requested || signal.aborted) return;
        requested = true;
        try {
            if (await sensor.requestPermission() === 'granted') listen();
        } catch { /* Gesture or sensor permissions unavailable. */ }
    };
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container,hooks,world=>{
        const {tree,scene,uniforms,density,preview,controls,camera} = world;
        const random = randomSequence(28406);
        if (controls) controls.minDistance=17;
        const floor=sky(world,random);
        scene.add(new THREE.HemisphereLight(0xb5d9ff,0x645694,1.17));
        const moon = new THREE.DirectionalLight(0xb9dfff,1.98);
        moon.position.set(-6,9,-3);
        scene.add(moon);
        const glow = new THREE.PointLight(0xff9a3b,4.28,5.6);
        glow.position.set(-.63,4.09,2.17);
        tree.add(glow);
        const gleam = new THREE.PointLight(0xffcb77,3.91,6.4);
        gleam.position.set(1.88,5.63,2.28);
        tree.add(gleam);
        const model=sculpture(tree);
        landscape(model,random);
        for(const [x,z,size] of [[-2.97,-1.36,4.33],[-.38,-2.46,4.8],[.67,-2.4,3.66],
            [-3.19,.66,2.88],[2.92,-1.47,3.49],[2.95,1.42,1.71]]) {
            fir(model,x,2.97,z,size,random);
        }
        const lights=[],lamps=[];
        christmas(model,lights,random,density);
        model.finish();
        const cabin=lodge(tree,lamps,random);
        fairyLights(tree,lights,uniforms);
        fairyLights(cabin,lamps,uniforms);
        plinth(tree);
        glass(tree);
        const motion=weather(world,cabin,random);
        function shake(){ motion.age.value=0; }
        const request = !preview && motionSensor(world.signal,shake);
        return {
            update(time,delta) {
                const age=motion.age.value=Math.min(8,motion.age.value+delta);
                const wind=ease(age/.51)*(1-ease((age-1.82)/5.53));
                motion.spin.value+=delta*4.16*wind;
                const wobble=(1-ease(age/1.56))*Math.sin(age*21.7);
                const open=preview ? 1 : ease(time/1.45);
                // The globe is wider than the shared stage's conical trees. Fit
                // its silhouette at the reset distance without fighting zoom.
                const width = Math.max(13.45, camera.aspect*(window.innerWidth<768 ? 26.5 : 23.2));
                const fit = Math.min(1, Math.tan(camera.fov*Math.PI/360)*width/(radius*1.22));
                const scale=(.84+.16*open)*fit;
                tree.scale.setScalar(scale);
                tree.rotation.set(.019*wobble,-.422*(1-open)+.072*Math.sin(time*.31),.069*wobble);
                tree.position.set(.19*wobble,5.25*(1-scale)+.11*Math.abs(wobble),0);
                floor.scale.setScalar(scale);
                floor.position.y=5.25-5.5*scale;
                glow.intensity=4.28*scale*scale;
                gleam.intensity=3.91*scale*scale;
            },
            replay() {
                motion.spin.value=0;
                motion.age.value=8;
            },
            trigger() {
                shake();
                if (request) request();
            }
        };
    });
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}

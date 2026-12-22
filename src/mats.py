"""All shaders. Every image used here is synthesised by tex_*.py."""
from bl import *

def bark(hero=True):
    m, t = material('bark_hero' if hero else 'bark_tree')
    if not t: return m
    uv = t.n('ShaderNodeUVMap').outputs[0]; c = t.attr('c'); ob = t.n('ShaderNodeTexCoord').outputs['Object']
    mv = t.img('bark_micro_v.png', t.scl(uv, (8, 16, 1)), 'Non-Color'); col = t.mix(1, t.img('bark_col.png', uv), t.m('MULTIPLY', mv, 2), 'MULTIPLY')
    if hero:
        big = t.noise(ob, 3.1, 4); fine = t.noise(ob, 140, 4, .65); vf = t.noise(ob, 900, 2, .6)
        col = t.hsv(col, .5, t.rng(big, .3, .7, .85, 1.15), t.rng(big, .3, .7, 1.18, .84))
        k = t.rng(t.m('ADD', c, t.m('MULTIPLY', t.m('SUBTRACT', fine, .5), 1.1)), .34, .60, smooth=True)
        gc = t.mix(vf, (.030, .048, .008, 1), (.165, .205, .030, 1)); gc = t.mix(t.rng(big, .35, .65), gc, t.hsv(gc, .47, .9, 1.25)); col = t.mix(k, col, gc)
        b = t.bump(t.img('bark_bump.png', uv, 'Non-Color'), .0040, .9); b = t.bump(t.img('bark_micro_h.png', t.scl(uv, (8, 16, 1)), 'Non-Color'), .0016, .8, b); b = t.bump(t.m('MULTIPLY', t.m('ADD', vf, fine), k), .0022, 1.0, b); r = t.rng(k, 0, 1, .80, .95)
    else:
        rnd = t.n('ShaderNodeObjectInfo').outputs['Random']; z = t.n('ShaderNodeSeparateXYZ', {0: ob}).outputs[2]
        g = t.m('MULTIPLY', t.rng(z, .1, 2.6, 1, 0, True), t.rng(t.noise(ob, 2.2, 4), .42, .62)); col = t.hsv(col, .5, .9, t.rng(rnd, 0, 1, .75, 1.15)); col = t.mix(t.m('MULTIPLY', g, .75), col, (.060, .085, .016, 1))
        b = t.bump(t.img('bark_full.png', uv, 'Non-Color'), .034, 1.0); r = .85
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': r, 'Specular IOR Level': .32, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

def leaf(k_trans=1.0, name='leaf'):
    m, t = material(name)
    if not t: return m
    uv = t.n('ShaderNodeUVMap').outputs[0]; c = t.attr('c'); rnd = t.n('ShaderNodeObjectInfo').outputs['Random']; dead = t.m('GREATER_THAN', t.n('ShaderNodeSeparateXYZ', {0: uv}).outputs[1], .5)
    col = t.img('leaf_col.png', uv); ve = t.img('leaf_vein.png', uv, 'Non-Color'); r2 = t.m('FRACT', t.m('ADD', t.m('MULTIPLY', c, 7.31), t.m('MULTIPLY', rnd, 3.7)))
    col = t.hsv(col, t.rng(r2, 0, 1, .485, .512), t.rng(c, 0, 1, .92, 1.12), t.rng(r2, 0, 1, .74, 1.22))
    back = t.n('ShaderNodeNewGeometry').outputs['Backfacing']; face = t.mix(t.m('MULTIPLY', back, .32), col, (.26, .27, .19, 1))
    b = t.bump(t.m('MULTIPLY', ve, t.rng(back, 0, 1, -1, 1)), .0007, .8)
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': face, 'Roughness': t.rng(dead, 0, 1, .40, .66), 'Specular IOR Level': t.rng(dead, 0, 1, .42, .15), 'Normal': b})
    lit = t.mix(t.m('MULTIPLY', ve, .55), t.hsv(col, .492, 1.10, 1.75), t.hsv(col, .5, .9, .75)); tl = t.n('ShaderNodeBsdfTranslucent', {0: lit, 1: b})
    mx = t.n('ShaderNodeMixShader', {0: t.rng(dead, 0, 1, .50 * k_trans, .27 * k_trans), 1: p, 2: tl}); t.n('ShaderNodeOutputMaterial', {0: mx}); return m

def green(name, a, b, trans=.4, rough=.5, warm=1.5, along=1, spec=.35):
    """Small herbs. a -> b along uv.y (or uv.x), tinted by c."""
    m, t = material(name)
    if not t: return m
    uv = t.n('ShaderNodeSeparateXYZ', {0: t.n('ShaderNodeUVMap').outputs[0]}).outputs[along]; c = t.attr('c'); rnd = t.n('ShaderNodeObjectInfo').outputs['Random']
    col = t.mix(uv, (*a, 1), (*b, 1)); col = t.hsv(col, t.rng(rnd, 0, 1, .48, .515), 1, t.rng(t.m('FRACT', t.m('ADD', c, rnd)), 0, 1, .70, 1.28))
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': rough, 'Specular IOR Level': spec}); tl = t.n('ShaderNodeBsdfTranslucent', {0: t.hsv(col, .49, 1.08, warm)}); mx = t.n('ShaderNodeMixShader', {0: trans, 1: p, 2: tl}); t.n('ShaderNodeOutputMaterial', {0: mx}); return m

def humus():
    m, t = material('humus')
    if not t: return m
    uv = t.n('ShaderNodeUVMap').outputs[0]; ob = t.n('ShaderNodeTexCoord').outputs['Object']; col = t.img('humus_col.png', uv); n = t.noise(ob, 1.7, 4); f = t.noise(ob, 260, 3, .6)
    col = t.hsv(col, .5, 1, t.rng(n, .3, .7, .65, 1.05)); d = t.n('ShaderNodeVectorMath', {0: ob}, operation='LENGTH').outputs[1]
    col = t.mix(t.rng(d, 5, 11), col, t.mix(t.rng(t.noise(ob, 9, 5, .7), .35, .65), (.020, .013, .007, 1), t.mix(t.rng(t.noise(ob, .35, 3), .42, .60), (.095, .052, .022, 1), (.050, .060, .016, 1))))       # far leaf carpet tone
    b = t.bump(t.img('humus_h.png', uv, 'Non-Color'), .012, .8); b = t.bump(f, .0016, .8, b); p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .88, 'Specular IOR Level': .25, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

def crumb():
    """Humus crumbs: every one its own brown, mottled, a few of them pale and dry."""
    m, t = material('crumb')
    if not t: return m
    rnd = t.n('ShaderNodeObjectInfo').outputs['Random']; ob = t.n('ShaderNodeTexCoord').outputs['Object']; n = t.noise(ob, 2.4, 5, .68); f = t.noise(ob, 8.5, 3, .6)
    col = t.ramp(rnd, [(0, (.020, .0125, .0076)), (.50, (.040, .0255, .0155)), (.84, (.070, .0455, .0285)), (.95, (.118, .076, .045)), (1, (.165, .112, .068))]); col = t.hsv(col, .5, t.rng(n, .3, .7, 1.08, .86), t.rng(n, .3, .7, .55, 1.45))
    b = t.bump(n, .0008, .8); b = t.bump(f, .0003, .9, b); p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .92, 'Specular IOR Level': .22, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

def hollow():
    """Callus lip, gnawed rim and punky heartwood of the nest hole. c = inside mask."""
    m, t = material('hollow')
    if not t: return m
    uv = t.n('ShaderNodeUVMap').outputs[0]; c = t.attr('c'); ob = t.n('ShaderNodeTexCoord').outputs['Object']; fib = t.m('ADD', t.m('MULTIPLY', t.noise(t.scl(ob, (170, 170, 15)), 1.0, 5, .62), .68), t.m('MULTIPLY', t.noise(t.scl(ob, (640, 640, 60)), 1.0, 3, .6), .32)); cr = t.rng(t.noise(t.scl(ob, (74, 74, 9)), 1.0, 3, .55), .36, .45, .30, 1); gr = t.noise(ob, 420, 4, .65); bl = t.noise(ob, 26, 4, .6)
    out = t.mix(fib, (.060, .047, .034, 1), (.225, .180, .125, 1)); out = t.mix(t.rng(t.noise(ob, 38, 5, .65), .46, .62), out, t.mix(gr, (.030, .045, .010, 1), (.120, .150, .040, 1))); gn = t.mix(fib, (.20, .105, .048, 1), (.44, .275, .145, 1)); ins = t.mix(fib, (.036, .020, .011, 1), (.175, .098, .050, 1)); ins = t.mix(t.rng(bl, .45, .65), ins, t.hsv(ins, .5, .8, .55)); ins = t.hsv(ins, .5, 1, cr)
    k = t.m('ADD', c, t.m('MULTIPLY', t.m('SUBTRACT', bl, .5), .25)); col = t.mix(t.rng(k, .02, .18), out, gn); col = t.mix(t.rng(k, .55, .98), col, ins); col = t.hsv(col, .5, 1, t.rng(gr, .3, .7, .7, 1.2))
    b = t.bump(fib, .0034, .9); b = t.bump(gr, .0011, .9, b); p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .82, 'Specular IOR Level': .28, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

def flesh(name, col, edge, trans, rough=.4, spec=.5, streak=0., bumpy=.0004):
    """Fungal tissue: diffuse + forward scatter. c: 1 centre -> 0 rim."""
    m, t = material(name)
    if not t: return m
    c = t.attr('c'); ob = t.n('ShaderNodeTexCoord').outputs['Object']; n = t.noise(ob, 260, 4, .6); u = t.n('ShaderNodeSeparateXYZ', {0: t.n('ShaderNodeUVMap').outputs[0]}).outputs[0]
    k = t.mix(t.rng(c, 0, .9), (*edge, 1), (*col, 1)); k = t.hsv(k, .5, 1, t.rng(n, .3, .7, .82, 1.12))
    if streak: k = t.mix(t.m('MULTIPLY', t.m('POWER', t.m('ABSOLUTE', t.m('SINE', t.m('MULTIPLY', u, 94.25))), 3), streak), k, t.hsv(k, .5, 1.1, .55))
    b = t.bump(n, bumpy, .7); p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': k, 'Roughness': rough, 'Specular IOR Level': spec, 'Normal': b}); tl = t.n('ShaderNodeBsdfTranslucent', {0: t.hsv(k, .495, 1.15, 1.35)}); t.n('ShaderNodeOutputMaterial', {0: t.n('ShaderNodeMixShader', {0: trans, 1: p, 2: tl})}); return m

def acorn_nut():
    m, t = material('nut')
    if not t: return m
    uv = t.n('ShaderNodeUVMap').outputs[0]; s = t.n('ShaderNodeSeparateXYZ', {0: uv}).outputs[1]; ob = t.n('ShaderNodeTexCoord').outputs['Object']
    st = t.noise(t.scl(ob, (900, 900, 60)), 1., 4, .6); bl = t.noise(ob, 130, 3); col = t.ramp(t.m('ADD', t.m('MULTIPLY', st, .7), t.m('MULTIPLY', bl, .3)), [(.30, (.085, .032, .010)), (.50, (.255, .105, .030)), (.70, (.44, .215, .070))])
    col = t.mix(t.rng(s, .10, .02), col, (.42, .30, .16, 1)); col = t.mix(t.rng(s, .50, .62, 0, .55), col, (.46, .30, .13, 1)); b = t.bump(st, .00012, .6)
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': t.rng(bl, .3, .7, .20, .34), 'Specular IOR Level': .55, 'Coat Weight': .25, 'Coat Roughness': .12, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

def acorn_cup():
    m, t = material('cup')
    if not t: return m
    c = t.attr('c'); ob = t.n('ShaderNodeTexCoord').outputs['Object']; n = t.noise(ob, 1500, 3, .7); col = t.mix(t.rng(c, .1, .95), (.060, .036, .018, 1), (.30, .235, .150, 1)); col = t.hsv(col, .5, 1, t.rng(n, .3, .7, .7, 1.25)); b = t.bump(n, .00025, 1)
    p = t.n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .85, 'Specular IOR Level': .2, 'Sheen Weight': .35, 'Sheen Roughness': .4, 'Normal': b}); t.n('ShaderNodeOutputMaterial', {0: p}); return m

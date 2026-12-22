"""The air of the wood: aerial perspective built into every distant material (exact under blur), and the sun's own disc."""
from bl import *
from stage import sun_vec
NEAR = {'shadowbody', 'pawskin', 'fur', 'furthin', 'claw', 'nut', 'cup', 'flesh', 'hollow', 'bedding', 'strand', 'tailfur'}     # never more than a few centimetres away
def haze(beta=.005, base=(.23, .29, .35), warm=(1.0, .80, .55), lobe=(.34, .85)):
    """Single scattering along the camera ray: extinction, cool light from the sky, a warm forward lobe towards the sun."""
    g = bpy.data.node_groups.new('haze', 'ShaderNodeTree'); g.interface.new_socket('Shader', in_out='INPUT', socket_type='NodeSocketShader'); g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    t = NT(g, False); gi, go = t.n('NodeGroupInput'), t.n('NodeGroupOutput'); lp = t.n('ShaderNodeLightPath').outputs; f = t.m('MULTIPLY', lp['Is Camera Ray'], t.m('SUBTRACT', 1., t.m('EXPONENT', t.m('MULTIPLY', t.m('MAXIMUM', t.m('SUBTRACT', lp['Ray Length'], 1.), 0.), -beta))))
    inc = t.n('ShaderNodeNewGeometry').outputs['Incoming']; c = t.m('MAXIMUM', t.n('ShaderNodeVectorMath', {0: inc, 1: tuple(-sun_vec())}, operation='DOT_PRODUCT').outputs['Value'], 0.); up = t.m('MULTIPLY_ADD', t.n('ShaderNodeSeparateXYZ', {0: inc}).outputs[2], -.45, .9)
    w = t.m('ADD', t.m('MULTIPLY', t.m('POWER', c, 4.), lobe[0]), t.m('MULTIPLY', t.m('POWER', c, 40.), lobe[1])); a = t.n('ShaderNodeEmission', {'Color': (*base, 1), 'Strength': up}); b = t.n('ShaderNodeEmission', {'Color': (*warm, 1), 'Strength': w}); t.put(go.inputs[0], t.n('ShaderNodeMixShader', {0: f, 1: gi.outputs[0], 2: t.n('ShaderNodeAddShader', {0: a, 1: b})}))
    for m in bpy.data.materials:
        if m.name in NEAR or not m.node_tree: continue
        for o in [n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeOutputMaterial']:
            l = o.inputs[0].links
            if not l: continue
            s = l[0].from_socket; q = m.node_tree.nodes.new('ShaderNodeGroup'); q.node_tree = g; m.node_tree.links.new(s, q.inputs[0]); m.node_tree.links.new(q.outputs[0], o.inputs[0])
        m.cycles.emission_sampling = 'NONE'
def sun_disc(L=1200., r=.00465):
    """Seen by the camera only; lighting comes from the sun lamp. Far below the true radiance, but enough for post to find it and add the glare."""
    w = bpy.context.scene.world.node_tree; t = NT(w, False); out = [n for n in w.nodes if n.bl_idname == 'ShaderNodeOutputWorld'][0]; s = out.inputs[0].links[0].from_socket; d = t.n('ShaderNodeVectorMath', {0: t.n('ShaderNodeNewGeometry').outputs['Incoming'], 1: tuple(-sun_vec())}, operation='DISTANCE').outputs['Value']
    k = t.m('MULTIPLY', t.rng(d, r * 1.06, r * .94, 0, L, True), t.n('ShaderNodeLightPath').outputs['Is Camera Ray']); t.put(out.inputs[0], t.n('ShaderNodeAddShader', {0: s, 1: t.n('ShaderNodeBackground', {0: (1., .93, .80, 1), 1: k})}))

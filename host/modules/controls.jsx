// Changing the items of an AE dropdown rebuilds the effect. Resolve it again
// by index before assigning its name or accessing the new Menu property.
function addRigControl(effects, type, name, value, labels) {
    var fx = effects.addProperty(type), index = fx.propertyIndex;
    if (labels) { fx.property(1).setPropertyParameters(labels); }
    fx = effects.property(index);
    fx.name = name;
    fx.property(1).setValue(value);
}
var moveSides = ["Bottom","Top","Left","Right"];

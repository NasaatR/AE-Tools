register("textReveal", function (args) {
    var comp = activeComp(), ls = selection(comp,true), fd = comp.frameDuration, steps = [];
    var animatorName = "AE Tools · Marker Reveal", names = args[1] ? ["In","Out"] : ["In"];
    function plan(l) {
        var text = l.property("ADBE Text Properties"), anims = text && text.property("ADBE Text Animators");
        var markers = l.property("ADBE Marker"), i, times, entry, last, exitStart;
        if (!anims || !markers || !anims.canAddProperty("ADBE Text Animator")) { fail("Select editable text layers only."); }
        if (l.stretch !== 100) { fail("Use unstretched text layers for this preset."); }
        for (i = 1; i <= anims.numProperties; i++) {
            if (anims.property(i).name === animatorName) { fail("A Marker Reveal already exists. Move its markers to edit timing."); }
        }
        entry = l.inPoint + args[0]*fd; last = l.outPoint - fd; exitStart = last - args[2]*fd;
        if (entry > last + 0.000001 || (args[1] && exitStart <= entry + 0.000001)) {
            fail("The layer is too short for these frame counts. Reduce them in Tool options.");
        }
        times = args[1] ? [entry,exitStart] : [entry];
        var cues = pendingCues(markers, names, times);
        return function () {
            var anim = anims.addProperty("ADBE Text Animator"), idx = anim.propertyIndex, k, selectors, selector, start;
            anim.name = animatorName;
            anim.property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity").setValue(0);
            selectors = anims.property(idx).property("ADBE Text Selectors");
            selector = selectors.numProperties ? selectors.property(1) : selectors.addProperty("ADBE Text Selector");
            start = selector.property("ADBE Text Percent Start");
            if (!start || !start.canSetExpression) { fail("AE did not expose a percentage selector."); }
            for (k = 0; k < cues.length; k++) { var mark = new MarkerValue(cues[k].name); mark.setParameters({aeToolsReveal:"1"}); markers.setValueAtTime(cues[k].time,mark); }
            start.expression = "var introFrames = " + args[0] + ", withExit = " + args[1] + ", exitFrames = " + args[2] + ";\n" + revealExpression;
            if (start.expressionError || !start.expressionEnabled) { fail(start.expressionError || "AE did not enable the selector expression."); }
        };
    }
    var i; for (i = 0; i < ls.length; i++) { steps.push(plan(ls[i])); }
    return steps;
});

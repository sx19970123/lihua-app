package uts.sdk.modules.mioNativeMotion

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal enum class Channel { x, y, rotate, scaleX, scaleY, opacity, value, blur, scrollLeft, scrollTop, color, backgroundColor }

// 只有计划声明的通道可以写入。五个变换量始终以同一份基准合成。
internal class Pose(base: DoubleArray) {
    val values = base.copyOf(Channel.entries.size)
    private var mask = 0
    val transforms get() = mask and 31 != 0
    init { require(base.size == 5) }

    fun register(key: String, scene: Boolean = false): Channel {
        val channel = Channel.valueOf(key)
        require(scene || channel < Channel.scrollLeft)
        require(!has(channel))
        mask = mask or (1 shl channel.ordinal)
        return channel
    }

    fun has(key: Channel) = mask and (1 shl key.ordinal) != 0
    operator fun get(key: Channel) = values[key.ordinal]
    operator fun set(key: Channel, value: Double) {
        values[key.ordinal] = when (key) {
            Channel.opacity, Channel.value -> value.coerceIn(0.0, 1.0)
            Channel.blur -> value.coerceIn(0.0, 32.0)
            Channel.scrollLeft, Channel.scrollTop -> value.coerceAtLeast(0.0)
            else -> value
        }
    }
}

private enum class Op(val count: Int = 2, val logical: Boolean = false) {
    input(1), constant(1), abs(1), step(1), map(1), clamp(3), `when`(3),
    add, sub, mul, div, hypot, lt(2, true), lte(2, true), gt(2, true), gte(2, true),
    eq(2, true), and(2, true), or(2, true)
}

private class Instruction(data: JSONObject, code: List<Instruction>, inputs: Int) {
    val op = Op.valueOf(data.getString("op"))
    private val args = data.getJSONArray("args").numbers(3)
    val literal = args.first()
    val a = if (op == Op.constant) 0 else literal.index()
    val b = if (args.size > 1) args[1].index() else 0
    val c = if (args.size > 2) args[2].index() else 0
    private val input = data.optJSONArray("input")?.numbers()
    private val output = data.optJSONArray("output")?.numbers()
    val depth: Int

    init {
        require(args.size == op.count)
        if (op == Op.map) {
            require(input != null && output != null && input.size >= 2 && input.size == output.size)
            for (i in 1 until input.size) require(input[i] > input[i - 1])
        } else require(input == null && output == null)
        var height = 1
        if (op == Op.input) require(a < inputs)
        else if (op != Op.constant) {
            for (i in args.indices) {
                val child = code[args[i].index()]
                require(child.op.logical == (op == Op.and || op == Op.or || op == Op.`when` && i == 0))
                height = max(height, child.depth + 1)
            }
            if (op == Op.clamp) require(code[b].op == Op.constant && code[c].op == Op.constant && code[b].literal <= code[c].literal)
        }
        require(height <= 128)
        depth = height
    }

    fun map(x: Double): Double {
        val xs = input!!
        val ys = output!!
        if (x <= xs.first()) return ys.first()
        if (x >= xs.last()) return ys.last()
        var lo = 0
        var hi = xs.lastIndex
        while (lo + 1 < hi) {
            val mid = (lo + hi) / 2
            if (x >= xs[mid]) lo = mid else hi = mid
        }
        val t = (x - xs[lo]) / (xs[hi] - xs[lo])
        return ys[lo] + (ys[hi] - ys[lo]) * t
    }
}

internal class MotionPlan(data: JSONObject) {
    val inputs = data.getJSONArray("inputs").numbers(256)
    val preference = data.preference()
    val follow = data.optJSONObject("follow")
    val followIndex = follow?.number("index")?.index() ?: -1
    private val code = ArrayList<Instruction>()
    private val results: DoubleArray
    private val stamps: IntArray
    private var tick = 0
    private val eventIds = data.getJSONArray("events").numbers(256).map { it.index() }.toIntArray()
    private val events = DoubleArray(eventIds.size)
    private val bindings: Array<Array<Binding>>
    val poses: Array<Pose>
    val morphs: Array<String?>
    private class Binding(val key: Channel, val id: Int, data: JSONObject) {
        private val colors: LongArray?

        init {
            val color = key == Channel.color || key == Channel.backgroundColor
            require(data.has("colors") == color)
            colors = if (color) {
                val pair = data.getJSONArray("colors")
                require(pair.length() == 2)
                LongArray(2) {
                    val value = (pair.get(it) as Number).toDouble()
                    require(value in 0.0..4294967295.0 && value == floor(value))
                    value.toLong()
                }
            } else null
        }

        // RGBA 按无符号整数传输。超出两端时直接使用端点，避免弹簧过冲改变颜色。
        fun sample(value: Double): Double {
            val pair = colors ?: return value
            if (value <= 0.0) return pair[0].toDouble()
            if (value >= 1.0) return pair[1].toDouble()
            var result = 0L
            for (shift in 24 downTo 0 step 8) {
                val a = (pair[0] shr shift) and 255
                val b = (pair[1] shr shift) and 255
                result = result * 256 + (a + (b - a) * value).roundToInt()
            }
            return result.toDouble()
        }
    }

    init {
        require(data.number("version") == if (follow == null) 1.0 else 2.0)
        if (follow != null) require(followIndex in inputs.indices && follow.getString("id").isNotEmpty())
        val program = data.getJSONArray("code")
        require(program.length() <= 4096)
        for (i in 0 until program.length()) code.add(Instruction(program.getJSONObject(i), code, inputs.size))
        results = DoubleArray(code.size)
        stamps = IntArray(code.size)
        for (id in eventIds) require(isCondition(id) || code[id].op == Op.step)
        val layers = data.getJSONArray("layers")
        require(layers.length() <= 256 && (layers.length() > 0 || events.isNotEmpty()))
        poses = layers.items(256) { Pose(it.getJSONArray("base").numbers(5)) }
        morphs = Array(layers.length()) { layers.getJSONObject(it).optString("morph").ifEmpty { null } }
        bindings = Array(poses.size) { i ->
            val pose = poses[i]
            val entries = layers.getJSONObject(i).getJSONArray("bindings").items(Channel.entries.size) {
                val id = it.number("id").index()
                require(!code[id].op.logical)
                Binding(pose.register(it.getString("key"), scene = true), id, it)
            }
            require(entries.isNotEmpty() && (pose.has(Channel.value) || pose.has(Channel.blur)) == (morphs[i] != null))
            entries
        }
        evaluate()
    }

    fun isCondition(id: Int) = id in code.indices && code[id].op.logical
    fun matches(id: Int) = read(id) != 0.0
    private fun bit(flag: Boolean) = if (flag) 1.0 else 0.0

    // 同一帧内只求值一次。条件短路，未命中的分支可以包含除零等无效计算。
    private fun read(id: Int): Double {
        if (stamps[id] == tick) return results[id]
        val n = code[id]
        val value = when (n.op) {
            Op.input -> inputs[n.a]
            Op.constant -> n.literal
            Op.abs -> abs(read(n.a))
            Op.step -> {
                val x = read(n.a)
                val lower = floor(x)
                if (x - lower < .5) lower else lower + 1
            }
            Op.map -> n.map(read(n.a))
            Op.clamp -> read(n.a).coerceIn(code[n.b].literal, code[n.c].literal)
            Op.`when` -> read(if (matches(n.a)) n.b else n.c)
            Op.and -> bit(matches(n.a) && matches(n.b))
            Op.or -> bit(matches(n.a) || matches(n.b))
            Op.add -> read(n.a) + read(n.b)
            Op.sub -> read(n.a) - read(n.b)
            Op.mul -> read(n.a) * read(n.b)
            Op.div -> read(n.a) / read(n.b)
            Op.hypot -> hypot(read(n.a), read(n.b))
            Op.lt -> bit(read(n.a) < read(n.b))
            Op.lte -> bit(read(n.a) <= read(n.b))
            Op.gt -> bit(read(n.a) > read(n.b))
            Op.gte -> bit(read(n.a) >= read(n.b))
            Op.eq -> bit(read(n.a) == read(n.b))
        }.checked()
        results[id] = value
        stamps[id] = tick
        return value
    }

    fun evaluate(): Boolean {
        if (tick == Int.MAX_VALUE) { stamps.fill(0); tick = 0 }
        tick++
        // 先求完整帧。任何一个有效分支出错时，外界仍只能读到上一次成功的结果。
        for (layer in bindings) for (b in layer) read(b.id)
        for (id in eventIds) read(id)
        for (i in bindings.indices) for (b in bindings[i]) poses[i][b.key] = b.sample(results[b.id])
        var changed = false
        for (i in eventIds.indices) {
            val v = results[eventIds[i]]
            if (v != events[i]) changed = true
            events[i] = v
        }
        return changed
    }

    fun events(): JSONArray = JSONArray().also {
        for (i in eventIds.indices) {
            if (isCondition(eventIds[i])) it.put(events[i] != 0.0) else it.put(events[i])
        }
    }
}

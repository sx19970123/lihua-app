import Foundation

// swiftc uni_modules/mio-native-motion/utssdk/app-ios/MotionScenePlan.swift scripts/mio-tests/motion-scene-plan.swift -o /tmp/motion-scene-plan
// 可选参数依次是由通用执行器生成的轨道与场景样本文件，不依赖 UIKit 或模拟器。
@main
struct MotionScenePlanTests {
    static func main() throws {
        try expressions()
        try validation()
        try tracks()
        if CommandLine.arguments.count > 1 { try compareTracks(CommandLine.arguments[1]) }
        if CommandLine.arguments.count > 2 { try compareScenes(CommandLine.arguments[2]) }
        print("ok  MotionScenePlan / MotionSceneTrack")
    }

    private static func close(_ actual: Double, _ expected: Double,
                              file: StaticString = #file, line: UInt = #line) {
        precondition(actual.isFinite && abs(actual - expected) <= 1e-7 * max(1, abs(expected)),
                     "实测 \(actual)，期望 \(expected)", file: file, line: line)
    }

    private static func reject<T>(_ run: () throws -> T, file: StaticString = #file, line: UInt = #line) {
        do { _ = try run() } catch { return }
        fatalError("未拒绝无效输入", file: file, line: line)
    }

    private static func expressions() throws {
        let json = """
        {"version":1,"inputs":[3,4],"code":[
            {"op":"input","args":[0]}, {"op":"input","args":[1]},
            {"op":"constant","args":[0]}, {"op":"constant","args":[1]}, {"op":"constant","args":[5]},
            {"op":"hypot","args":[0,1]}, {"op":"map","args":[5],"input":[0,5,10],"output":[-1,0.5,2]},
            {"op":"sub","args":[0,1]}, {"op":"abs","args":[7]}, {"op":"add","args":[0,1]},
            {"op":"mul","args":[9,1]}, {"op":"div","args":[3,0]}, {"op":"gt","args":[0,2]},
            {"op":"gte","args":[5,4]}, {"op":"lt","args":[2,11]}, {"op":"and","args":[12,14]},
            {"op":"lte","args":[0,2]}, {"op":"or","args":[16,14]}, {"op":"when","args":[12,11,2]},
            {"op":"eq","args":[5,4]}, {"op":"clamp","args":[9,2,4]}
        ],"layers":[
            {"base":[0,0,0,1,1],"bindings":[{"key":"x","id":5},{"key":"y","id":7},{"key":"rotate","id":8},
                {"key":"scaleX","id":18},{"key":"scaleY","id":20},{"key":"opacity","id":6}]},
            {"base":[10,20,30,2,3],"bindings":[{"key":"opacity","id":10}]}
        ],"events":[12,13,15,16,17,19]}
        """
        let plan = try JSONDecoder().decode(MotionScenePlan.self, from: Data(json.utf8))
        try plan.evaluate(plan.inputs)
        let frame = plan.frames[0], mask = plan.frames[1]
        precondition(frame.hasTransform && frame.x == 5 && frame.y == -1 && frame.rotate == 1)
        precondition(frame.scaleX == 1 / 3 && frame.scaleY == 5 && frame.opacity == 0.5)
        precondition(!mask.hasTransform && mask.x == 10 && mask.scaleY == 3 && mask.opacity == 1)
        precondition(plan.events == [true, true, true, false, true, true].map(MotionScenePlan.Event.condition))
        try plan.evaluate([0, 0]) // when / and / or 都不得访问除零分支。
        precondition(plan.frames[0].scaleX == 0 && plan.frames[1].opacity == 0)
        precondition(plan.events == [false, false, false, true, true, false].map(MotionScenePlan.Event.condition))
        try plan.evaluate([-12, 1])
        precondition(plan.frames[1].opacity == 0 && plan.frames[0].opacity == 1)
        // 第二个节点溢出时，前一个节点和所有事件仍应保留先前的结果。
        reject { try plan.evaluate([1e200, 1e200]) }
        precondition(plan.frames[0].y == -13 && plan.frames[1].opacity == 0 && plan.events[0] == .condition(false))
        reject { try plan.evaluate([0]) }
        reject { try plan.evaluate([0, .infinity]) }
        reject { try plan.evaluate([.nan, 0]) }
        try plan.evaluate([0, 2.5])
        precondition(plan.frames[0].x == 2.5 && plan.frames[0].scaleY == 2.5)
    }

    private static func validation() throws {
        func decode(_ code: String, binding: String = #"{"key":"x","id":0}"#,
                    events: String = "", inputs: String = "0") throws -> MotionScenePlan {
            let layers = binding.isEmpty ? "" : #"{"base":[0,0,0,1,1],"bindings":[\#(binding)]}"#
            let json = """
            {"version":1,"inputs":[\(inputs)],"code":[\(code)],"layers":[\(layers)],"events":[\(events)]}
            """
            return try JSONDecoder().decode(MotionScenePlan.self, from: Data(json.utf8))
        }
        let input = #"{"op":"input","args":[0]}"#
        let axes = #"{"key":"scrollLeft","id":0},{"key":"scrollTop","id":0}"#
        let scroll = try decode(input, binding: axes)
        try scroll.evaluate([80.5])
        precondition(!scroll.frames[0].hasTransform && scroll.frames[0].scrollLeft == 80.5 && scroll.frames[0].scrollTop == 80.5)
        let mixed = try decode(input, binding: axes + #",{"key":"x","id":0}"#)
        try mixed.evaluate([-10])
        precondition(mixed.frames[0].hasTransform && mixed.frames[0].x == -10 && mixed.frames[0].scrollLeft == 0)
        let color = try decode(input, binding: #"{"key":"color","id":0,"colors":[4294967295,0]}"#)
        try color.evaluate([0.5])
        precondition(!color.frames[0].hasTransform && color.frames[0].color == 0x80808080)
        for pair in ["[]", "[0]", "[0,1,2]", "[-1,0]", "[0,4294967296]", "[0,1.5]", "null"] {
            reject { _ = try decode(input, binding: #"{"key":"color","id":0,"colors":\#(pair)}"#) }
        }
        reject { _ = try decode(input, binding: #"{"key":"backgroundColor","id":0}"#) }
        reject { _ = try decode(input, binding: #"{"key":"opacity","id":0,"colors":[0,1]}"#) }
        let comparison = input + #",{"op":"eq","args":[0,0]}"#
        let listeners = try decode(comparison, binding: "", events: "1,1")
        try listeners.evaluate([1])
        precondition(listeners.events == [.condition(true), .condition(true)] && listeners.frames.isEmpty)
        let steps = try decode(comparison + #",{"op":"step","args":[0]}"#, binding: "", events: "1,2")
        for (input, expected) in [(-1.51, -2.0), (-1.5, -1), (-0.5, 0), (0.49, 0), (0.5, 1), (32.8, 33)] {
            try steps.evaluate([input])
            precondition(steps.events == [.condition(true), .step(expected)])
        }
        let data = try JSONEncoder().encode(steps.events)
        precondition(String(decoding: data, as: UTF8.self) == "[true,33]")
        let constant = try decode(#"{"op":"constant","args":[-1.5]}"#, inputs: "")
        try constant.evaluate([])
        precondition(constant.frames[0].x == -1.5)
        reject { try decode(input, binding: "") }
        reject { try decode(input, events: "0") }
        reject { try decode(input, events: "-1") }
        reject { try decode(comparison, binding: #"{"key":"opacity","id":1}"#) }
        reject { try decode(input, binding: #"{"key":"x","id":0},{"key":"x","id":0}"#) }
        for key in ["left", "top", "width", "height", "borderRadius", "value", "blur", "unknown"] {
            reject { try decode(input, binding: #"{"key":"\#(key)","id":0}"#) }
        }
        reject { try decode(input, binding: #"{"key":"x","id":1}"#) }
        reject { try decode(input, inputs: Array(repeating: "0", count: 257).joined(separator: ",")) }
        for invalid in [
            #"{"op":"abs","args":[0]}"#, #"{"op":"abs","args":[1]},{"op":"abs","args":[0]}"#,
            #"{"op":"input","args":[1]}"#, #"{"op":"input","args":[-1]}"#, #"{"op":"input","args":[0.5]}"#,
            #"{"op":"input","args":[1e100]}"#, #"{"op":"constant","args":[1e500]}"#,
            input + #",{"op":"add","args":[0]}"#, input + #",{"op":"and","args":[0,0]}"#,
            input + #",{"op":"when","args":[0,0,0]}"#, comparison + #",{"op":"mul","args":[0,1]}"#,
            input + #",{"op":"map","args":[0],"input":[1,1],"output":[0,1]}"#,
            input + #",{"op":"map","args":[0],"input":[0,1],"output":[0]}"#,
            input + #",{"op":"constant","args":[2]},{"op":"constant","args":[1]},{"op":"clamp","args":[0,1,2]}"#
        ] { reject { try decode(invalid) } }
        let division = try decode(input + #",{"op":"div","args":[0,0]}"#, binding: #"{"key":"x","id":1}"#)
        try division.evaluate([2])
        reject { try division.evaluate([0]) }
        precondition(division.frames[0].x == 1)
        var chain = input
        for i in 0..<127 { chain += #",{"op":"abs","args":[\#(i)]}"# }
        let last = try decode(chain, binding: #"{"key":"x","id":127}"#)
        try last.evaluate([-2])
        precondition(last.frames[0].x == 2)
        reject { try decode(chain + #",{"op":"abs","args":[127]}"#) }
    }

    private static func tracks() throws {
        func track(_ spans: String, direction: Int = 1, duration: Double = 1020,
                   position: Double = 0) throws -> MotionSceneTrack {
            let json = """
            {"value":9,"position":\(position),"direction":\(direction),"duration":\(duration),"spans":[\(spans)]}
            """
            return try JSONDecoder().decode(MotionSceneTrack.self, from: Data(json.utf8))
        }
        func span(_ curve: String) -> String {
            #"{"start":20,"end":1020,"from":2,"to":12,"curve":[\#(curve)]}"#
        }
        let idle = try track("", direction: 0, duration: 0)
        precondition(idle.sample(5) == 9 && idle.velocity(5) == 0)
        precondition(idle.constant && idle.delay(0, reverse: false).isInfinite)
        let steps = try track("""
            {"start":10,"end":10,"from":1,"to":2,"curve":[0]},
            {"start":10,"end":10,"from":2,"to":3,"curve":[0]},
            {"start":30,"end":50,"from":3,"to":5,"curve":[0]}
        """, direction: -1, duration: 50, position: 40)
        precondition(steps.sample(9) == 1 && steps.sample(10) == 3 && steps.sample(20) == 3)
        precondition(steps.velocity(10) == 0 && steps.velocity(30) == 100 && steps.velocity(50) == 0)
        precondition(steps.sample(40) == 4 && steps.sample(50) == 5)
        precondition(steps.delay(0, reverse: false) == 10 && steps.delay(10, reverse: false) == 20)
        precondition(steps.delay(20, reverse: true) == 10 && steps.delay(10, reverse: true) == 0)
        precondition(steps.delay(40, reverse: true) <= 0 && steps.delay(50, reverse: false).isInfinite)
        let cases: [(String, Double, Double?)] = [
            ("0", 0.5, 10), ("1,0.25,0.5,0.75,1", 0.6875, nil),
            ("2,4,0,0", 1 - cos(1.0), 0), ("2,100,20,0", 1 - 6 * exp(-5.0), 0),
            ("2,3,4,0", 1 + (exp(-1.5) - 3 * exp(-0.5)) / 2, 0),
            ("3", 0.5, 0), ("4", 0.5, 0), ("5", (1 - 5 * exp(-4.0)) / (1 - 9 * exp(-8.0)), 0),
            ("6", 0.75, 20), ("7,1.5", 0.6875, 15)
        ]
        for (curve, middle, speed) in cases {
            let item = try track(span(curve))
            precondition(item.sample(0) == 2 && item.sample(20) == 2 && item.sample(1020) == 12)
            precondition(item.velocity(0) == 0 && item.velocity(1020) == 0)
            close(item.sample(520), 2 + 10 * middle)
            if let speed = speed { close(item.velocity(20), speed) }
        }
        let spring = try track(span("2,120,10,-2"))
        close(spring.velocity(20), -20)
        close(spring.sample(1019.999), 12)
        for bad in ["", "0,0", "1,-1,0,0,0", "1,0,0,2,1", "2,0,1,0", "2,1,-1,0", "7", "8"] {
            reject { try track(span(bad)) }
        }
        reject { try track("") }
        reject { try track(span("0"), direction: 0) }
        reject { try track(span("0"), direction: 2) }
        reject { try track(span("0"), position: -1) }
        reject { try track(span("0"), duration: 1000) }
        reject { try track(span("0") + "," + span("0")) }
    }

    private static func compareTracks(_ path: String) throws {
        struct Fixture: Decodable {
            struct Sample: Decodable { let time, value, velocity: Double }
            let track: MotionSceneTrack
            let samples: [Sample]
        }
        let data = try Data(contentsOf: URL(fileURLWithPath: path))
        let fixtures = try JSONDecoder().decode([Fixture].self, from: data)
        precondition(!fixtures.isEmpty)
        for item in fixtures {
            precondition(!item.samples.isEmpty)
            for sample in item.samples {
                close(item.track.sample(sample.time), sample.value)
                close(item.track.velocity(sample.time), sample.velocity)
            }
        }
        print("ok  \(fixtures.count) 条 TS 轨道对照")
    }

    private static func compareScenes(_ path: String) throws {
        struct Fixture: Decodable {
            struct Frame: Decodable {
                let x, y, rotate, scaleX, scaleY: Double
                let opacity, scrollLeft, scrollTop: Double?
                let color, backgroundColor: UInt32?
            }
            struct Sample: Decodable {
                let inputs: [Double]
                let frames: [Frame]
                let events: [Bool]
            }
            let plan: MotionScenePlan
            let samples: [Sample]
        }
        let data = try Data(contentsOf: URL(fileURLWithPath: path))
        let fixtures = try JSONDecoder().decode([Fixture].self, from: data)
        precondition(!fixtures.isEmpty)
        for item in fixtures {
            precondition(!item.samples.isEmpty)
            for sample in item.samples {
                try item.plan.evaluate(sample.inputs)
                precondition(item.plan.events == sample.events.map(MotionScenePlan.Event.condition) && item.plan.frames.count == sample.frames.count)
                for (frame, expected) in zip(item.plan.frames, sample.frames) {
                    close(frame.x, expected.x)
                    close(frame.y, expected.y)
                    close(frame.rotate, expected.rotate)
                    close(frame.scaleX, expected.scaleX)
                    close(frame.scaleY, expected.scaleY)
                    if let opacity = expected.opacity { close(frame.opacity!, opacity) }
                    else { precondition(frame.opacity == nil) }
                    precondition(frame.scrollLeft == expected.scrollLeft && frame.scrollTop == expected.scrollTop)
                    precondition(frame.color == expected.color && frame.backgroundColor == expected.backgroundColor)
                }
            }
        }
        print("ok  \(fixtures.count) 个 TS 联动场景对照")
    }
}

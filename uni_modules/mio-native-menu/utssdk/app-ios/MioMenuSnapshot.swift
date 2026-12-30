import Foundation

/// 页面只发送渲染数据，选项路径保留字符串键与数字键的区别。
struct MioMenuSnapshot: Decodable {
    struct Button: Decodable, Equatable {
        let title, icon, voice, appearance, tint: String
        let round, disabled, loading: Bool
        let height, fontSize, iconSize, gap: CGFloat
    }
    struct Item: Decodable, Equatable {
        let id, label, icon: String
        let checked, disabled, danger, keep, branch: Bool
    }
    struct Group: Decodable, Equatable {
        let size: String
        let items: [Item]
    }
    static let root = "[]"
    // 按钮携带控件外观，整行预览按视图当前尺寸计算默认圆角。
    let button: Button?
    let previewRadius: CGFloat?
    let previewRow: Bool?
    let levels: [String: [Group]]

    /// 两个入口都要能定位到根层，空根层表示等待异步数据。
    static func decode(_ payload: String) -> MioMenuSnapshot? {
        guard let value = try? JSONDecoder().decode(Self.self, from: Data(payload.utf8)),
              value.levels[root] != nil else { return nil }
        return value
    }
}

# ORCA Hand 复刻记录

[下载物料清单和工时表（Excel）](https://github.com/jiemcloold/ORCAhand-DIY-CN/releases/download/v0.1.0/ORCAhand-V2-CN.xlsx)　·　[安装中文操作台](#怎么安装)　·　[看 B 站视频](https://www.bilibili.com/video/BV1aKkWzyE6o/)

我复刻的是 **ORCA Hand V2.1 飞特版右手**。从找配件到调试好，前后用了 **69 个小时**，总共花了 **3,647.30 元**。

视频发出来以后，很多朋友问我配件都是在哪儿买的，还有最后演示的那个中文页面能不能分享。下面是我当时用的采购表和自己整合的中文操作台。

[![在 B 站观看《零基础，做一只灵巧手到底有多难？我复刻了一只 ORCA Hand，成本、耗时和踩坑全分享》](docs/images/video.jpg)](https://www.bilibili.com/video/BV1aKkWzyE6o/)

## 物料清单

官方的清单已经很详细了，不过很多链接指向国外的网站。照着上面的规格在国内找，有的东西换个叫法就能搜到，有的得跟卖家反复确认尺寸。前期调研和买配件加起来就用了 21 个半小时。

[下载我当时用的 Excel](https://github.com/jiemcloold/ORCAhand-DIY-CN/releases/download/v0.1.0/ORCAhand-V2-CN.xlsx)。第一张表是采购清单，**购买链接在 G 列**。第二张表记了每天做了什么、花了多长时间。

有几样东西我买错了，表里保留的是当时的记录。比如第 48 行那两个 5V 风扇，我后来还得单独弄个电池盒给它们供电。还有些东西列了出来，实际上没花钱，像最后四行的线，买舵机的时候就配齐了。

准备下单的话，可以先看一下[哪些配件我买错了，哪些不用单买](docs/build-notes.md)。要送去打印的文件在[官方硬件仓库](https://github.com/orcahand/orcahand_hardware)，记得选对应的舵机版本和左右手。

## 中文操作台

![中文操作台截图，模拟模式下的右手模型和关节控制面板](docs/images/console.png)

组装好以后，光是张紧、校准这两步就要反复做。用的都是官方写好的程序，分散在几个不同的目录里。为了省得每次都去找，我把常用的程序放到了同一个页面里，也把界面翻成了中文。

比如查哪根绳子松了、重新张紧，都在「装配维护」里。摄像头遥操也可以从操作台启动，调用的是官方的独立程序。其他功能对应哪个脚本，可以查[这张对照表](docs/official-scripts.md)。

### 怎么安装

[自己按步骤安装](docs/installation.md)　·　[给 AI 助手的部署说明](AGENTS.md)

<details>
<summary>用 AI 帮忙安装？点这里复制这段话</summary>

> 帮我安装 https://github.com/jiemcloold/ORCAhand-DIY-CN 。先读 AGENTS.md 和 docs/installation.md，检查电脑环境，然后启动模拟模式。不要覆盖已有配置，不要连接机械手或打开摄像头。装好后告诉我怎么打开和退出。

</details>

**第一次先断开机械手的 USB 和电源，用模拟模式看看界面。** 模拟模式不会启动摄像头遥操。

视频里用的是我自己调好的那只手。仓库里的 [v0.1.0](https://github.com/jiemcloold/ORCAhand-DIY-CN/releases/tag/v0.1.0) 目前只在 macOS 上验证了模拟模式，实机运动、校准和摄像头遥操还没完整测过。我的校准文件没放上来，每只手都要单独校准。准备接实物时，请先读[实机配置说明](docs/hardware.md)。

---

感谢 [ORCA Hand 团队](https://github.com/orcahand) 把硬件设计、控制软件和装配过程都公开了。我之前没做过硬件，能把这只手做出来，很大程度上是因为他们的资料足够详细。

[问题反馈](https://github.com/jiemcloold/ORCAhand-DIY-CN/issues) · [代码许可](LICENSE) · [文档和采购表许可](LICENSE-DOCS.md) · [第三方项目与许可](THIRD_PARTY_NOTICES.md)

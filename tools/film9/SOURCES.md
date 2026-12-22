# 第 9 镜的复原依据

## 模型与运动

基于 [GMyhf 的圆明园项目 V13.62](https://github.com/GMyhf/yuanmingyuan/tree/e5dbf28530d39ba0c5cf13c9c0f62ca70d585653) 在本机整理。准备脚本生成的 `out/film9/input/vendor` 是该版本的建模模块，`generated` 保留了本机导出的动物高细分表面和原始摆位。第 9 镜的正面机位、每秒 24 帧和 108–335 的时间范围沿用项目。预览图由样片 4K 帧缩小得到。

在正面轨迹之外另设一台跟随鹿眼对焦的低机位长焦摄影机，截取同一条时间线的 192–287 帧。实景面积、光照方向、铜像着色、水流速度、树种和季节均属镜头设计。调整了十犬和喷口的相对位置，以减少前后遮挡。

## 历史与实景参照

[仓库所收《大水法正面》](https://github.com/GMyhf/yuanmingyuan/blob/e5dbf28530d39ba0c5cf13c9c0f62ca70d585653/refs/ref9.png) 用于推演完整门冠、宝瓶、两侧卷叶和叠水。第 90 镜建模脚本中的石券、外柱、蚌壳与裙板用于对齐遗址纹样。取保存较完整的一侧外柱补全另一侧，减轻风化，并补建承托。池岸花纹和侧苑植物有艺术加工。没有用测绘数据确定绝对尺度，也没有把照片直接贴到立面上。

下面的照片用作观察参照。第 9 镜输入包不收录它们。

| 编号 | 文件与来源页 | 作者 | 页面所列许可 |
| --- | --- | --- | --- |
| D41 | [Yuanmingyuan Ruins of Dashuifa 202510.jpg](https://commons.wikimedia.org/wiki/File:Yuanmingyuan_Ruins_of_Dashuifa_202510.jpg) | Air7538 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| D10 | [Dashuifa, Beijing.jpg](https://commons.wikimedia.org/wiki/File:Dashuifa,_Beijing.jpg) | 钉钉 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| D18 | [Ruins of Dashuifa 20130126.jpg](https://commons.wikimedia.org/wiki/File:Ruins_of_Dashuifa_20130126.jpg) | New house in the Summer Palace ( 颐园新居 ) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) |
| D00 | [20090731 Remains of the Old Summer Palace 01.jpg](https://commons.wikimedia.org/wiki/File:20090731_Remains_of_the_Old_Summer_Palace_01.jpg) | Windmemories | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |

## 环境与扫描资产

使用 [Poly Haven 的 CC0 资产](https://polyhaven.com/license)。输入清单保留每个输入文件的字节数和 SHA-256 摘要。

| 用途 | 来源及作者 |
| --- | --- |
| 晨光天空 | [Qwantani Sunrise Pure Sky](https://polyhaven.com/a/qwantani_sunrise_puresky)，Greg Zaal、Jarod Guest |
| 薄云 | [Kloofendal 38d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky)，Greg Zaal、Jarod Guest |
| 叶冠、枝干 | [Tree Small 02](https://polyhaven.com/a/tree_small_02)，Rico Cilliers |
| 池岛湿石 | [Rock 07](https://polyhaven.com/a/rock_07)、[Rock 09](https://polyhaven.com/a/rock_09)，Jenelle van Heerden |
| 池岛湿石 | [Namaqualand Boulder 05](https://polyhaven.com/a/namaqualand_boulder_05)，Jenelle van Heerden、Dario Barresi |
| 石材底色 | [Marble Rock 01](https://polyhaven.com/a/marble_rock_01)，Amal Kumar |
| 砂岩斑纹 | [Old Sandstone 02](https://polyhaven.com/a/old_sandstone_02)，Dimitrios Savva |
| 石材表面与湿态细节 | [Rock Pitted Mossy](https://polyhaven.com/a/rock_pitted_mossy)，Dimitrios Savva、Rico Cilliers |

上表的许可只指对应的 Poly Haven 资产。代码、铜像和第 90 镜资料保留原有署名与权利信息。

将个人头像、项目截图、插画等静态资源放在此目录。

avatar.jpg 是站点使用的原始头像（1024×1024）。首屏的点云数据由
tools/build_avatar_cloud.py 从它生成到 js/avatar-cloud-data.js；
在浏览器禁用 JavaScript 时，avatar.jpg 也会作为静态回退图片显示。

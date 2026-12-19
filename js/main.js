/* ============ 光标 + 名字橙色文字高亮 ============ */
  (function(){
    if (!window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;

    const ring     = document.querySelector('.cursor');
    const dot      = document.querySelector('.cursor-dot');
    const nameWrap = document.querySelector('.name-wrap');

    let mx = innerWidth / 2, my = innerHeight / 2;
    let rx = mx, ry = my;

    /* 高亮圆半径：常态与光标环外径一致（34px 直径 → 17px 半径） */
    let radius = 0;
    let targetRadius = 17;

    addEventListener('mousemove', e => {
      mx = e.clientX;
      my = e.clientY;
      dot.style.transform = `translate3d(${mx}px, ${my}px, 0) translate(-50%, -50%)`;
    });

    /* 名字元素位置缓存 */
    let nameRect = nameWrap ? nameWrap.getBoundingClientRect() : null;
    function updateRect(){
      if (nameWrap) nameRect = nameWrap.getBoundingClientRect();
    }
    addEventListener('scroll', updateRect, { passive:true });
    addEventListener('resize', updateRect);
    if (document.fonts && document.fonts.ready){
      document.fonts.ready.then(updateRect);
    }

    let frame = 0;
    (function loop(){
      frame++;

      /* 环形光标拖尾 */
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;

      /* 高亮圆半径平滑 */
      radius += (targetRadius - radius) * 0.16;

      /* 定期刷新 rect，兼顾滚动与字体加载 */
      if (frame % 15 === 0) updateRect();

      /* 光标位置换算成名字元素内的局部坐标，
         驱动橙色圆心的位置与大小 */
      if (nameWrap && nameRect){
        nameWrap.style.setProperty('--mx', (rx - nameRect.left) + 'px');
        nameWrap.style.setProperty('--my', (ry - nameRect.top)  + 'px');
        nameWrap.style.setProperty('--r',  radius.toFixed(1) + 'px');
      }

      requestAnimationFrame(loop);
    })();

    /* hover 放大时，高亮圆半径同步放大 */
    document.querySelectorAll('a, button, .card, .tag, .avatar-cloud').forEach(el => {
      el.addEventListener('mouseenter', () => {
        ring.classList.add('is-hover');
        targetRadius = 34;
      });
      el.addEventListener('mouseleave', () => {
        ring.classList.remove('is-hover');
        targetRadius = 17;
      });
    });
  })();

  /* ============ 滚动进度 + 导航状态 ============ */
  (function(){
    const bar = document.querySelector('.progress');
    const nav = document.getElementById('nav');

    function onScroll(){
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? Math.min(scrollY / max, 1) : 0;
      bar.style.transform = `scaleX(${p})`;
      nav.classList.toggle('scrolled', scrollY > 40);
    }
    addEventListener('scroll', onScroll, { passive:true });
    onScroll();
  })();

  /* ============ 滚动显现 ============ */
  (function(){
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting){
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -60px 0px' });

    document.querySelectorAll('.reveal').forEach(el => io.observe(el));
  })();

  /* ============ 导航高亮 ============ */
  (function(){
    const links = [...document.querySelectorAll('.nav-links a')];
    const sections = links
      .map(a => document.querySelector(a.getAttribute('href')))
      .filter(Boolean);

    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        links.forEach(a => a.classList.toggle(
          'active',
          a.getAttribute('href') === '#' + entry.target.id
        ));
      });
    }, { threshold: 0.35, rootMargin: '-20% 0px -55% 0px' });

    sections.forEach(s => io.observe(s));
  })();

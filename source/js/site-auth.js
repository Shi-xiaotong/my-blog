(function(){
try{
var API=(window.SITE_CFG&&window.SITE_CFG.AUTH_API)||'https://auth.233002.xyz';
var token=localStorage.getItem('anime_token')||'';
var user=JSON.parse(localStorage.getItem('anime_user')||'null');
var currentView='login';

function isLoggedIn(){return !!token;}

function render(){
  var bar=document.getElementById('site-auth-bar');
  if(!bar)return;
  if(isLoggedIn()){
    var avatarHtml=user&&user.avatar_url?'<span class="auth-avatar-sm"><img src="'+user.avatar_url+'" alt=""></span>':'<span class="auth-avatar-sm"><i class="fas fa-user" style="font-size:10px"></i></span>';
    var name=user?(user.display_name||(user.email?user.email.split('@')[0]:'User')):'';
    bar.innerHTML='<div class="auth-user-info">'
      +'<span class="auth-profile" onclick="window.location.href=\'/user/\'" title="个人中心">'
      +  avatarHtml
      +  '<span class="auth-name">'+name+'</span>'
      +'</span>'
      +'<button class="auth-logout" onclick="siteAuthLogout()" title="退出"><i class="fas fa-sign-out-alt"></i></button>'
      +'</div>';
  }else{
    bar.innerHTML='<a class="site-page auth-login-btn" style="cursor:pointer" onclick="showSiteLoginModal()"><i class="fas fa-fw fa-user"></i><span> 登录</span></a>';
  }
}

function showLoginModal(){
  var m=document.getElementById('site-login-modal');
  if(m){m.classList.add('show');switchView('login');resetLoginForm();}
}

function hideLoginModal(){
  var m=document.getElementById('site-login-modal');if(m)m.classList.remove('show');
}

function resetLoginForm(){
  var err=document.getElementById('slmError');if(err)err.textContent='';
  var els=['slmEmailInput','slmPasswordInput'];
  els.forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  currentView='login';
}

function logout(){
  fetch(API+'/api/auth/logout',{method:'POST',headers:{'Authorization':'Bearer '+token}}).catch(function(){});
  token='';user=null;
  localStorage.removeItem('anime_token');
  localStorage.removeItem('anime_user');
  render();
}

function switchView(view){
  currentView=view;
  var err=document.getElementById('slmError');if(err)err.textContent='';
}

// Login with email + password
function login(){
  var email=document.getElementById('slmEmailInput').value.trim();
  var password=document.getElementById('slmPasswordInput').value;
  var err=document.getElementById('slmError');
  if(!email||email.indexOf('@')<0){err.textContent='请输入有效邮箱';err.style.color='#e94560';return;}
  if(!password){err.textContent='请输入密码';err.style.color='#e94560';return;}
  err.textContent='登录中...';err.style.color='#aaa';
  var btn=document.getElementById('slmLoginBtn');if(btn)btn.disabled=true;
  fetch(API+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email,password:password})})
  .then(function(r){return r.json()})
  .then(function(data){
    if(btn)btn.disabled=false;
    if(data.error){
      if(data.need_oauth){
        err.textContent='该账号请用 GitHub 或 Google 登录';err.style.color='#2563EB';
      }else{
        err.textContent=data.error;err.style.color='#e94560';
      }
      return;
    }
    token=data.token;user=data.user;
    localStorage.setItem('anime_token',token);
    localStorage.setItem('anime_user',JSON.stringify(user));
    render();hideLoginModal();try{window.dispatchEvent(new Event('anime_login_change'));}catch(e){}
  })
  .catch(function(){if(btn)btn.disabled=false;err.textContent='网络错误';err.style.color='#e94560';});
}

function handleOAuthCallback(){
  var params=new URLSearchParams(window.location.search);
  var authParam=params.get('auth');
  if(authParam){
    try{
      var data=JSON.parse(decodeURIComponent(authParam));
      if(data.token && data.user && data.user.email){
        token=data.token;user=data.user;
        localStorage.setItem('anime_token',token);
        localStorage.setItem('anime_user',JSON.stringify(user));
        render();
        // 通知 user-center 重新加载
        try{window.dispatchEvent(new Event('anime_login_change'));}catch(e){}
      }
    }catch(e){}
    var url=new URL(window.location.href);
    url.searchParams.delete('auth');
    window.history.replaceState({},'',url.toString());
  }
}

function validate(){
  if(!token){render();return;}
  fetch(API+'/api/auth/me',{headers:{'Authorization':'Bearer '+token}})
  .then(function(r){
    // 只有令牌确实失效(401/403)才登出；网络错误/5xx 一律保留本地登录态
    if(r.status===401||r.status===403){
      token='';user=null;
      localStorage.removeItem('anime_token');
      localStorage.removeItem('anime_user');
      render();
      return null;
    }
    if(!r.ok){throw new Error('http '+r.status);}
    return r.json();
  })
  .then(function(data){
    if(!data)return;
    if(data.user){user=data.user;localStorage.setItem('anime_user',JSON.stringify(user));}
    if(data.has_password===false){
      var u=JSON.parse(localStorage.getItem('anime_user')||'{}');
      u._no_password=true;localStorage.setItem('anime_user',JSON.stringify(u));
    }
    render();
    // 校验完成后再广播一次，确保依赖登录态的组件(个人中心)及时刷新
    try{window.dispatchEvent(new Event('anime_login_change'));}catch(e){}
  })
  .catch(function(){
    // 网络抖动/接口异常：不清登录态
    render();
  });
}

function init(){
  handleOAuthCallback();
  ensureBar();
  ensureModal();
  validate();
}

function ensureBar(){
  if(document.getElementById('site-auth-bar')){render();return;}
  var nav=document.getElementById('nav')
    || document.querySelector('#nav .menus_items')
    || document.querySelector('.menus_items')
    || document.getElementById('nav-container');
  if(nav){
    var bar=document.createElement('div');
    bar.id='site-auth-bar';
    nav.appendChild(bar);
  }
  render();
}

function ensureModal(){
  if(document.getElementById('site-login-modal'))return;
  var modal=document.createElement('div');modal.id='site-login-modal';
  modal.innerHTML='<div class="slm-box">' +'<button class="slm-close" onclick="hideSiteLoginModal()" aria-label="关闭">×</button>'
    +'<h3>水星引力m 博客</h3>'
    +'<div class="slm-error" id="slmError"></div>'
    // Login view
    +'<div id="slmLoginView">' +'<p class="slm-sub">登录后即可使用个人中心与互动功能</p>'
    +'<div class="slm-oauth">'
    +'<button class="slm-oauth-btn github" onclick="siteGithubLogin()"><span class="slm-icon"><i class="fab fa-github"></i></span> GitHub</button>'
    +'<button class="slm-oauth-btn google" onclick="siteGoogleLogin()"><span class="slm-icon"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg></span> Google</button>'
    +'</div>'
    +'<div class="slm-divider">或使用邮箱密码登录</div>'
    +'<div class="slm-email-form">'
    +'<form onsubmit="return false">'
    +'<input type="email" id="slmEmailInput" placeholder="邮箱地址" autocomplete="email" onkeydown="if(event.key===\'Enter\')siteLogin()">'
    +'<input type="password" id="slmPasswordInput" placeholder="密码" autocomplete="current-password" onkeydown="if(event.key===\'Enter\')siteLogin()">'
    +'<button class="slm-submit" id="slmLoginBtn" onclick="siteLogin()">登录</button>'
    +'</form>'
    +'</div>'
    +'</div>'
    +'</div>';
  document.body.appendChild(modal);
  modal.addEventListener('click',function(e){if(e.target===this)hideLoginModal();});
  switchView('login');
}

// Expose globals
window.showSiteLoginModal=showLoginModal;
window.hideSiteLoginModal=hideLoginModal;
window.siteGithubLogin=function(){window.location.href=API+'/api/auth/github';};
window.siteGoogleLogin=function(){window.location.href=API+'/api/auth/google';};
window.siteLogin=login;
window.siteSwitchView=switchView;
window.siteAuthLogout=logout;
window._siteAuth={isLoggedIn:isLoggedIn,getUser:function(){return user;},getToken:function(){return token;},showLogin:showLoginModal};

if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',init);}else{init();}
document.addEventListener('pjax:complete',function(){init();});
window.addEventListener('storage',function(e){if(e.key==='anime_token'||e.key==='anime_user'){token=localStorage.getItem('anime_token')||'';user=JSON.parse(localStorage.getItem('anime_user')||'null');render();}});
window.addEventListener('focus',function(){var t=localStorage.getItem('anime_token')||'';if(t!==token){token=t;user=JSON.parse(localStorage.getItem('anime_user')||'null');render();}});
}catch(e){console.error('[site-auth] init error:',e);}
})();

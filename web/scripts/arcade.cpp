// Violet light tunnel overlay. RGB24 frames at 480 square, loop after 144 frames.
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <algorithm>
constexpr int N=480;
unsigned char pixels[N*N*3];
double random01(){return rand()/double(RAND_MAX);}
struct Beam{double angle,depth,x,y;int speed;};
Beam rays[96];
void color(int x,int y,double power,bool amber){
 if(x<0||x>=N||y<0||y>=N)return;
 auto px=pixels+3*(y*N+x);
 const double violet[]={.69,.19,1},gold[]={1,.63,.18};
 for(int k=0;k<3;k++)px[k]=std::min(255.,px[k]+power*(amber?gold:violet)[k]);
}
void glow(double x,double y,double r,double b,bool warm=false){
 for(int j=-r;j<=r;j++)for(int i=-r;i<=r;i++){
  double fade=1-(i*i+j*j)/(r*r);
  if(fade>0)color(x+i,y+j,b*fade*fade,warm);
 }
}
int main(){
 for(auto& s:rays){
  double a=random01()*6.283185;
  s={a,random01(),cos(a),sin(a)*.8,2+int(random01()*4)};
 }
 for(int f=0;f<144;f++){
  std::fill_n(pixels,N*N*3,0);
  double t=f/144.;
  for(int n=0;n<96;n++){
   auto s=rays[n];
   double u=fmod(t*s.speed+s.depth,1.),r=57/(1.07-u),x=213+s.x*r,y=302+s.y*r;
   double opacity=sin(u*3.14159);
   if(x>115&&x<350&&y<245)opacity*=.075;
   if(n%4==0){
    double intensity=opacity*(.55+.45*sin(s.angle+t*37.699));
    glow(x,y,13,90*intensity,true);
    for(int k=-7;k<=7;k++)for(int j=-1;j<=1;j++){
     color(x+k,y+j,245*intensity,true);
     color(x+j,y+k,245*intensity,true);
    }
   }else{
    for(int j=0;j<44;j++){
     double h=1-j/44.,len=r*j/175.;
     glow(x-s.x*len,y-s.y*len,1.5+r/180,opacity*h*h*r);
    }
   }
  }
  for(int side:{-1,1}){
   const double pulse=std::pow(.5+.5*cos(37.699*t),4);
   glow(213+side*65,322,68,125*pulse);
   for(int i=0;i<100;i++){
    double u=fmod(3*t+1-i*.0025,1.),x=213+side*(46+252*u);
    double y=318-158*u+10*sin(u*6.283+side);
    double w=(1-i/100.)*sin(u*3.14159);
    glow(x,y,3,175*w);glow(x,y,15,14*w);
   }
   for(int k=0;k<5;k++){
    double x=240+side*(152+12*k),y=54+52*k;
    double pulse=pow(.5+.5*sin(18.84956*t+k+side),6);
    glow(x,y,43,82*pulse);
    for(int i=-18;i<18;i++)glow(x+i,y-i*.42,2.5,pulse*100);
   }
  }
  fwrite(pixels,1,sizeof(pixels),stdout);
 }
}

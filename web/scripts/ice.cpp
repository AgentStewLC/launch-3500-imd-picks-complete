// Seamless 6s ice spray layer. RGB24 at 480x480, 24 fps, additive composition.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
constexpr int N=480;
unsigned char frame[N*N*3];
double unit(){return rand()/double(RAND_MAX);}
struct Chip{double x,y,z,vx,vy,vz,angle,time,size;};
Chip particles[290];
void glow(double x,double y,double rx,double ry,double amp,double white=0.){
 for(int i=std::max(0,int(y-ry));i<std::min(N,int(y+ry+1));i++)
 for(int j=std::max(0,int(x-rx));j<std::min(N,int(x+rx+1));j++){
  double dx=(j-x)/rx,dy=(i-y)/ry,q=1-dx*dx-dy*dy;
  if(q<=0)continue;
  double b=q*q*amp;
  auto p=&frame[3*(i*N+j)];
  for(int k=0;k<3;k++)p[k]=std::min(255.,p[k]+b*(k==1?1.:k==2?.76+.24*white:.13+.87*white));
 }
}
int main(){
 for(auto &p:particles){
  double side=unit()>.5?1:-1;
  p={side*(20+100*unit()),185+unit()*72,1+unit()*.6,side*(10+120*unit()),-135-unit()*590,unit()*.8,unit()*6.28,unit(),.65+unit()*2.8};
 }
 for(int f=0;f<144;f++){
  std::fill_n(frame,N*N*3,0);
  double t=f/144.;
  for(int i=0;i<290;i++){
   auto p=particles[i];
   double age=fmod(t*(i%2?3:4)+p.time,1.),z=p.z-age*p.vz;
   double x=240+(p.x+p.vx*age)/z,y=240+(p.y+p.vy*age+410*age*age)/z;
   double rot=age*13+p.angle,b=sin(age*3.14159),r=p.size/z;
   if(abs(x-240)<85&&y<205)b*=.22;
   glow(x,y,r*3,r*3,30*b);
   for(int h=-2;h<=2;h++)glow(x+r*h*cos(rot)*.65,y+r*h*sin(rot)*.65,r,r,156*b,.8);
  }
  for(int side:{-1,1}){
   double pulse=pow(.5+.5*sin(12.56637*t+side),4.);
   glow(240+side*208,74,150,130,pulse*58);
   glow(240+side*208,74,110,4,pulse*112,.8);
   for(int n=0;n<175;n++){
    double u=fmod(2*t+1-n*.0014,1.),b=sin(3.14159265*u)*(1-n/175.);
    double x=240+side*(-260+600*u),y=385-275*u+45*sin(4.4*u)+side*27;
    if(y<155&&abs(x-240)<90)b*=.15;
    glow(x,y,6,3,116*b,.18);glow(x,y,16,12,12*b);
   }
  }
  fwrite(frame,1,sizeof(frame),stdout);
 }
}

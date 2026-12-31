// Silent, seamless additive light layer. Pipe RGB24 to ffmpeg at 24fps.
#include <cmath>
#include <cstdio>
#include <algorithm>
#include <cstdlib>
const int W=800,H=400;
unsigned char pix[H][W][3];
double rand01(){return rand()/double(RAND_MAX);}
struct Spark{double x,y,z,phase,v;};
Spark p[130];
void light(double x,double y,double radius,double strength,bool gold){
 for(int j=std::max(0,int(y-radius));j<std::min(H,int(y+radius+1));j++)
 for(int i=std::max(0,int(x-radius));i<std::min(W,int(x+radius+1));i++){
  double d=((x-i)*(x-i)+(y-j)*(y-j))/(radius*radius);
  if(d>1)continue;
  double b=(1-d)*(1-d)*strength;
  for(int c=0;c<3;c++){
   double color=gold?(c==0?1:c==1?.68:.23):(c==0?.22:c==1?.74:1);
   pix[j][i][c]=std::min(255.,pix[j][i][c]+b*color);
  }
 }
}
int main(int argc,char**){
 const bool gold=argc==1;
 for(auto &s:p)s={rand01(),rand01(),rand01(),rand01(),1+floor(2*rand01())};
 for(int f=0;f<144;f++){
  std::fill_n(&pix[0][0][0],W*H*3,0);
  double t=f/144.;
  for(auto s:p){
   double u=fmod(s.phase+t*s.v,1.),a=6.283185*u;
   double z=1.6+s.z+.35*cos(a),k=2/z;
   double x=400+k*(s.x*880-440+48*sin(a));
   double y=220+k*(s.y*410-205-130*u);
   double b=sin(u*3.141593)*sin(u*3.141593);
   double r=1.4*k+s.z*1.4;
   light(x,y,4*r,b*45,gold);
   light(x,y,r,b*260,gold);
   if(s.z>.84)for(int i=1;i<11;i++)light(x-i*.72,y+i,1.6,b*(11-i)*8,gold);
  }
  for(int i=0;i<180;i++){
   double u=fmod(t*2+1-i/1400.,1.),x=W*u;
   double y=gold?300-170*u+53*sin(6.283*u):290-176*u+19*cos(21*u)+9*sin(63*u);
   double b=(1-i/180.)*sin(u*3.141593);
   light(x,y,2,b*100,gold);light(x,y,10,b*6,gold);
  }
  fwrite(pix,1,sizeof(pix),stdout);
 }
}

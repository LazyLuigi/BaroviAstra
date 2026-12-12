// CPU offline renderer for depth samples from --rgbd. The camera, frustum,
// scene geometry, hidden-surface resolution and motion are evaluated in 3D.
// Usage: reproject <folder> [first-frame [exclusive-end]] > rgb24.raw
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

using namespace std;
struct Vec {
    double x,y,z;
    Vec operator-(Vec b)const{return {x-b.x,y-b.y,z-b.z};}
    double dot(Vec b)const{return x*b.x+y*b.y+z*b.z;}
};
struct Camera { Vec r,u,f,p; double focal; };
int W,H;
double guard;
string root;
vector<Camera> cams;
vector<int> keys;
float invDepth[65536];

void readCameras(){
    ifstream in(root+"/poses.txt");
    int n;
    if(!(in>>W>>H>>guard>>n)||n<2||W<2||H<2||guard<=0||W>32768||H>32768||size_t(W)*H>128000000)throw runtime_error("invalid sequence");
    for(int i=0;i<n;++i){
        double m[17];
        for(double& v:m)if(!(in>>v))throw runtime_error("short pose list");
        if(m[16]<=0)throw runtime_error("invalid focal length");
        cams.push_back({{m[0],m[1],m[2]},{m[4],m[5],m[6]},
            {-m[8],-m[9],-m[10]},{m[12],m[13],m[14]},H*.5/m[16]});
    }
    ifstream indices(root+"/keys.txt");
    int k;
    while(indices>>k)keys.push_back(k);
    if(keys.size()<2||keys.front()!=0||keys.back()!=n-1||!is_sorted(keys.begin(),keys.end())||
       adjacent_find(keys.begin(),keys.end())!=keys.end())
        throw runtime_error("incomplete key list");
    for(int i=0;i<65536;i++){
        double d=.16*exp2(i*(16.26/65535.));
        invDepth[i]=d>12200.?1e-8:1./d;
    }
}
struct Sample{
    vector<unsigned char> data;
    int index=-1;
    bool read(int t,bool optional=false){
        if(t==index)return true;
        char n[32];snprintf(n,sizeof(n),"/rgbd/%06d.rgbd",t);
        ifstream file(root+n,ios::binary);
        // The recorder publishes atomically, so a present file is complete.
        if(!file&&optional)return false;
        if(!file&&getenv("BAROVIA_FOLLOW")){
            for(int wait=0;!file&&wait<600;++wait){
                this_thread::sleep_for(chrono::milliseconds(500));
                file.open(root+n,ios::binary);
            }
        }
        if(!file)throw runtime_error("missing "+root+n);
        data.resize(size_t(W)*H*5);
        if(!file.read((char*)data.data(),data.size()))throw runtime_error("short sample");
        index=t;
        return true;
    }
};
struct Pixel {
    float z,r,g,b,w;
    inline void put(float q,const unsigned char* c,float a){
        if(a<.009f||q<z*.974f)return;
        if(q>z*1.027f){
            *this={q,a*c[0],a*c[1],a*c[2],a};
        }else{
            z=max(z,q);r+=a*c[0];g+=a*c[1];b+=a*c[2];w+=a;
        }
    }
};
struct Projected {float x=0,y=0,z=0;};
// Join samples on the same patch of ground or water. Only rasterize expanded
// footprints: 1:1 projections already have full coverage from the point pass.
void surface(vector<Pixel>& target,Projected p,Projected a,Projected b,const unsigned char* src){
    if(abs(p.z-a.z)>.039f*p.z||abs(p.z-b.z)>.039f*p.z)return;
    const float ax=a.x-p.x,ay=a.y-p.y,bx=b.x-p.x,by=b.y-p.y;
    float det=ax*by-ay*bx;
    if(det<1.53f||det>88.f||abs(ax)+abs(bx)>15||abs(ay)+abs(by)>15)return;
    const float inv=1.f/det;
    int x0=max(0,int(ceil(p.x+min(0.f,ax)+min(0.f,bx)-.06f)));
    int x1=min(W-1,int(p.x+max(0.f,ax)+max(0.f,bx)+.06f));
    int y0=max(0,int(ceil(p.y+min(0.f,ay)+min(0.f,by)-.06f)));
    int y1=min(H-1,int(p.y+max(0.f,ay)+max(0.f,by)+.06f));
    auto left=src-5,up=src-5*W;
    for(int y=y0;y<=y1;++y)for(int x=x0;x<=x1;++x){
        Pixel& q=target[y*W+x];
        if(q.w>.47f&&q.z>=p.z*.96f)continue;
        float u=((x-p.x)*by-(y-p.y)*bx)*inv;
        float v=((y-p.y)*ax-(x-p.x)*ay)*inv;
        if(u<-.04f||u>1.04f||v<-.04f||v>1.04f)continue;
        u=clamp(u,0.f,1.f);v=clamp(v,0.f,1.f);
        float near=p.z+u*(a.z-p.z)+v*(b.z-p.z);
        if(near<q.z*.977f)continue;
        auto diagonal=up-5;
        if(abs(int(diagonal[3])-int(src[3]))>1)diagonal=up;
        auto bilinear=[&](int c){
            return (1-v)*((1-u)*src[c]+u*left[c])+v*((1-u)*up[c]+u*diagonal[c]);
        };
        q={near,bilinear(0),bilinear(1),bilinear(2),1.f};
    }
}
// Transform from the old optical frame to the new one. Work with inverse
// depths to preserve the distant cloud layer when crossing a mountain ridge.
struct Column{ float x,y,z,p; };
void project(const Sample& old, const Camera& cam, vector<Pixel>& pixels){
    const Camera a=cams[old.index];
    const Vec mov=a.p-cam.p;
    float cx=.5f*(W-1),cy=.5f*(H-1);
    auto coeff=[&](Vec axis)->Column{
        return {float(a.r.dot(axis)*guard/a.focal),float(a.u.dot(axis)*guard/a.focal),
            float(a.f.dot(axis)),float(mov.dot(axis))};
    };
    const Column r=coeff(cam.r),u=coeff(cam.u),f=coeff(cam.f);
    float focal=cam.focal;
    fill(pixels.begin(),pixels.end(),Pixel{});
    vector<Projected> prev(W);
    for(int y=0;y<H;++y){
        float ry=r.z+(y-cy)*r.y,uy=u.z+(y-cy)*u.y,fy=f.z+(y-cy)*f.y;
        auto src=old.data.data()+5*W*y;
        Projected last;
        for(int x=0;x<W;++x,src+=5){
            const float q=invDepth[(src[3]<<8)+src[4]];
            const float z=fy+(x-cx)*f.x+q*f.p;
            if(z<.025f){last=prev[x]=Projected{};continue;}
            const float iz=1.f/z;
            float sx=cx+focal*iz*(ry+(x-cx)*r.x+q*r.p);
            float sy=cy+focal*iz*(uy+(x-cx)*u.x+q*u.p);
            Projected point{sx,sy,q*iz};
            if(z<.94f&&y&&x&&sx>-15&&sx<W+15&&sy>-15&&sy<H+15)
                surface(pixels,point,last,prev[x],src);
            prev[x]=last=point;
            if(sx<0||sx>=W-1||sy<0||sy>=H-1)continue;
            int ix=int(sx),iy=int(sy);
            float wx=sx-ix,wy=sy-iy;
            Pixel *p=pixels.data()+iy*W+ix;
            p[0].put(q*iz,src,(1-wx)*(1-wy));
            p[1].put(q*iz,src,wx*(1-wy));
            p[W].put(q*iz,src,(1-wx)*wy);
            p[W+1].put(q*iz,src,wx*wy);
        }
    }
}
struct Color {
    float r=0,g=0,b=0,z=0;
};
inline Color resolve(const Pixel& a,const Pixel& b,float mix){
    if(a.w==0)return {b.r/b.w,b.g/b.w,b.b/b.w,b.z};
    if(b.w==0)return {a.r/a.w,a.g/a.w,a.b/a.w,a.z};
    float wa=(1-mix)*min(a.w,1.f),wb=mix*min(b.w,1.f);
    // Favour nearer surfaces at disocclusions. Do not let a single near
    // sub-pixel suppress a whole background texel around fine needles.
    if(a.z>1.065f*b.z)wb/=1+14.f*wa;
    if(b.z>1.065f*a.z)wa/=1+14.f*wb;
    float norm=1/(wa+wb);
    // Keep motion tied to the visible surface, including on an exact key.
    float depth=(a.z*wa+b.z*wb)*norm;
    wa*=norm/a.w;wb*=norm/b.w;
    return {a.r*wa+b.r*wb,a.g*wa+b.g*wb,a.b*wa+b.b*wb,depth};
}

// Depth-aware push/pull. Premultiplied splats have already been resolved;
// zero inverse depth means uncovered. Preserve the far side of a disocclusion
// instead of dragging a near trunk or wall out into the missing background.
inline Color gather(const Color& a,const Color& b,const Color& c,const Color& d,
                  float wa=1,float wb=1,float wc=1,float wd=1){
    float far=1e16f;
    if(a.z>0)far=min(far,a.z);
    if(b.z>0)far=min(far,b.z);
    if(c.z>0)far=min(far,c.z);
    if(d.z>0)far=min(far,d.z);
    if(far>1e15f)return {};
    const float cutoff=1.24f*far;
    Color result{};
    float sum=0;
    auto accum=[&](const Color& v,float k){
        if(!v.z)return;
        if(v.z>cutoff)k*=max(.05f,far/(9*(v.z-cutoff)+far));
        result.r+=v.r*k;result.g+=v.g*k;result.b+=v.b*k;
        result.z+=min(v.z,cutoff)*k;sum+=k;
    };
    accum(a,wa);accum(b,wb);accum(c,wc);accum(d,wd);
    float norm=1/sum;
    return {result.r*norm,result.g*norm,result.b*norm,result.z*norm};
}

class Background {
    vector<vector<Color>> levels;
    vector<vector<unsigned char>> counts;
public:
    Background():levels(32),counts(32){}
    void fillGaps(vector<Color>& fine,int w,int h,Color ambient,int level=0){
        if(w==1&&h==1) {fine.front()=ambient;return;}
        int cols=(w+1)/2,rows=(h+1)/2;
        auto& coarse=levels[level];
        coarse.resize(size_t(cols)*rows);
        auto& children=counts[level];
        children.resize(coarse.size());
        bool missing=false;
        for(int y=0;y<rows;y++){
            const Color* row=&fine[2*y*w];
            const Color* next=2*y+1<h?row+w:row;
            for(int x=0;x<cols;x++){
                int a=2*x,b=min(w-1,a+1);
                Color& p=coarse[y*cols+x];
                p=gather(row[a],row[b],next[a],next[b]);
                int n=(row[a].z>0)+(row[b].z>0)+(next[a].z>0)+(next[b].z>0);
                children[y*cols+x]=n;
                missing|=n==0;
            }
        }
        if(missing)fillGaps(coarse,cols,rows,ambient,level+1);
        for(int y=0;y<h;y++){
            const Color* first=&coarse[(y/2)*cols];
            const Color* second=&coarse[clamp(y/2+(y%2?1:-1),0,rows-1)*cols];
            for(int x=0;x<w;x++){
                auto& p=fine[y*w+x];
                // Reduce coarse-grid block edges: a parent supported by only
                // one child must not dominate its entire footprint. Never
                // modify measured colours at the native resolution.
                int n=level?counts[level-1][y*w+x]:4*int(p.z>0);
                if(n==4)continue;
                int a=x/2,b=clamp(a+(x%2?1:-1),0,cols-1);
                // On broad empty footprints interpolate the background
                // continuously. Rejecting new depth layers at a coarse texel
                // boundary would make large squares visible across the sky.
                Color q;
                if(level<=1)q=gather(first[a],first[b],second[a],second[b],9,3,3,1);
                else {
                    auto mix=[&](float Color::*k){
                        return (9*(first[a].*k)+3*(first[b].*k)+3*(second[a].*k)+(second[b].*k))/16;
                    };
                    q={mix(&Color::r),mix(&Color::g),mix(&Color::b),mix(&Color::z)};
                }
                if(!n){p=q;continue;}
                float keep=n*.25f;
                p={q.r+keep*(p.r-q.r),q.g+keep*(p.g-q.g),q.b+keep*(p.b-q.b),
                    q.z+keep*(p.z-q.z)};
            }
        }
    }
};

// First resolve single-pixel gaps directly from the four measured neighbours.
// This has a fixed amount of work per gap and never copies a previous fill.
int localFill(vector<Color>& frame,vector<int>& holes){
    for(int p:holes){
        if(p<W||p>=W*(H-1)||p%W==0||p%W==W-1)continue;
        const Color &a=frame[p-1],&b=frame[p+1],&c=frame[p-W],&d=frame[p+W];
        if(!(a.z>0&&b.z>0)&&!(c.z>0&&d.z>0))continue;
        // Negative marks temporary results, never a measured neighbour.
        frame[p]=gather(a.z>0?a:Color{},b.z>0?b:Color{},c.z>0?c:Color{},d.z>0?d:Color{});
        frame[p].z=-frame[p].z;
    }
    int n=0;
    for(int p:holes){
        if(frame[p].z<0)frame[p].z=-frame[p].z;
        else holes[n++]=p;
    }
    holes.resize(n);
    return n;
}

// Symmetric shutter around the exact current camera. Linearising camera
// motion at the shutter centre avoids unbounded projections when a very
// close object passes behind the camera during the next frame.
void expose(const Camera& prev,const Camera& now,const Camera& next,
    const vector<Color>& frame,vector<unsigned char>& rgb){
    Vec baseline=prev.p-next.p;
    auto derivative=[&](Vec before,Vec axis,Vec after)->Column{
       Vec change=after-before;
       return {float(.5*now.r.dot(change)/now.focal),float(.5*now.u.dot(change)/now.focal),
           float(.5*now.f.dot(change)),float(.5*baseline.dot(axis))};
    };
    Column r=derivative(prev.r,now.r,next.r),u=derivative(prev.u,now.u,next.u),f=derivative(prev.f,now.f,next.f);
    float cx=.5f*(W-1),cy=.5f*(H-1),focal=now.focal;
    float zoom=.5f*(next.focal-prev.focal)/focal;
    unsigned char* dest=rgb.data();
    for(int y=H-1;y>=0;--y){
        float ry=r.z+(y-cy)*r.y,uy=u.z+(y-cy)*u.y,fy=f.z+(y-cy)*f.y;
        for(int x=0;x<W;++x){
            int id=y*W+x;
            Color c=frame[id];
            const float q=c.z;
            float dz=zoom-(fy+(x-cx)*f.x+q*f.p);
            float dx=(x-cx)*dz+focal*(ry+(x-cx)*r.x+q*r.p);
            float dy=(y-cy)*dz+focal*(uy+(x-cx)*u.x+q*u.p);
            const float speed=sqrt(dx*dx+dy*dy);
            if(speed>2.65f){
                // 270 degree shutter. Bound its footprint on very close passes.
                float halfSpan=min(.375f*speed,min(24.f,.025f*W));
                int pairs=min(12,int(halfSpan*.87f)+1);
                float rate=halfSpan/((pairs+.5f)*speed);
                dx*=rate;dy*=rate;
                float norm=1;
                for(int s=-pairs;s<=pairs;s++){
                    if(!s)continue;
                    float fx=x+.5f+dx*s,fy=y+.5f+dy*s;
                    if(fx<0||fx>=W||fy<0||fy>=H)continue;
                    const auto& b=frame[int(fy)*W+int(fx)];
                    float a=1.f-.47f*float(s*s)/(pairs*pairs);
                    if(b.z>q*1.35f)a*=.13f;
                    else if(b.z*1.60f<q)a*=.47f;
                    c.r+=b.r*a;c.g+=b.g*a;c.b+=b.b*a;
                    norm+=a;
                }
                c.r/=norm;c.g/=norm;c.b/=norm;
            }
            *dest++=static_cast<unsigned char>(c.r+.5f);
            *dest++=static_cast<unsigned char>(c.g+.5f);
            *dest++=static_cast<unsigned char>(c.b+.5f);
        }
    }
}
int render(int lo,int hi){
    Sample left,right,support;
    const size_t size=W*H;
    vector<Pixel> pa(size),pb(size);
    vector<Color> out(size);
    vector<unsigned char> rgb(size*3);
    vector<int> holes;
    Background background;
    int maxHoles=0,peak=0,worstFill=0,worstFrame=0;
    for(int i=lo;i<hi;++i){
        auto next=upper_bound(keys.begin(),keys.end(),i);
        if(right.index==*(next-1))swap(left,right);
        left.read(*(next-1));right.read(*next);
        const float t=float(i-left.index)/(right.index-left.index);
        project(left,cams[i],pa);
        if(t>0)project(right,cams[i],pb);
        else fill(pb.begin(),pb.end(),Pixel{});
        holes.clear();
        for(size_t p=0;p<size;++p){
            if(pa[p].w+pb[p].w>0)out[p]=resolve(pa[p],pb[p],t);
            else {out[p]={};holes.push_back(p);}
        }
        int uncovered=holes.size();
        if(uncovered>maxHoles){maxHoles=uncovered;peak=i;}
        if(uncovered)localFill(out,holes);
        // Wide sideways sweeps may reveal a patch hidden from both bracketing
        // views. Try real 3D surfaces from the preceding key before extending
        // the background. Never wait for a future frame or replace a hit.
        if(holes.size()>size/20&&next-keys.begin()>=2&&support.read(*(next-2),true)){
            project(support,cams[i],pa);
            int n=0;
            for(int h:holes){
                auto& p=pa[h];
                if(p.w>.055f)out[h]={p.r/p.w,p.g/p.w,p.b/p.w,p.z};
                else holes[n++]=h;
            }
            holes.resize(n);
            if(n)localFill(out,holes);
        }
        if(!holes.empty()){
            // A completely empty frustum can only happen for a broken or
            // under-sampled path. Retain the local ambient colour in that
            // case, flag that interval, and continue the diagnostic render.
            auto c=left.data.data()+size*3/4*5;
            if(holes.size()==size)cerr<<"Missing frustum at "<<i<<"; add a key\n";
            Color ambient{float(c[0]),float(c[1]),float(c[2]),1.e-8f};
            background.fillGaps(out,W,H,ambient);
        }
        if(int(holes.size())>worstFill){worstFill=holes.size();worstFrame=i;}
        expose(cams[max(i-1,0)],cams[i],cams[i+1],out,rgb);
        if(fwrite(rgb.data(),1,rgb.size(),stdout)!=rgb.size())return 2;
        if(i%300==0)cerr<<"Frame "<<i<<" / "<<hi<<", gaps "<<uncovered<<", pull "<<holes.size()<<"\n";
    }
    cerr<<"Max uncovered: "<<maxHoles<<" ("<<100.*maxHoles/size<<"%) at "<<peak<<"\n";
    cerr<<"Max background extension: "<<worstFill<<" ("<<100.*worstFill/size<<"%) at "<<worstFrame<<"\n";
    return 0;
}
int main(int argc,char**argv){
    try{
        if(argc<2)throw runtime_error("Expected a sequence directory");
        root=argv[1];readCameras();
        int lo=argc>2?stoi(argv[2]):0,hi=argc>3?stoi(argv[3]):keys.back();
        if(lo<0||lo>=hi||hi>keys.back())throw runtime_error("invalid range");
        return render(lo,hi);
    }catch(const exception& e){cerr<<e.what()<<"\n";return 1;}
}

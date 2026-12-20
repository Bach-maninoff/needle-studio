#include <mach-o/dyld.h>
#include <limits.h>
#include <stdlib.h>
#include <stdio.h>
#include <unistd.h>
#include <string.h>
#include <libgen.h>
int main(int argc,char **argv){
 char exe[PATH_MAX], full[PATH_MAX];
 uint32_t cap=sizeof(exe);
 if(_NSGetExecutablePath(exe,&cap)||!realpath(exe,full)||chdir(dirname(full))||chdir("../../.."))return 1;
 int test=argc==2&&!strcmp(argv[1],"--test");
 if(!test){
  if(!freopen(".startup.log","w",stdout))return 1;
  dup2(STDOUT_FILENO,STDERR_FILENO);
 }
 setenv("PATH","/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",1);
 setenv("PYTHONDONTWRITEBYTECODE","1",1);
 execl(".runtime/env/bin/python",".runtime/env/bin/python","studio.py",test?"--test":NULL,(char*)0);
 perror("Needle");return 1;
}

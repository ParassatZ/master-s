import sys,io,contextlib; sys.argv=["b","../work/ext_mula"]
import omr,bench
for t in ([.7,.55,.94],[.66,.5,.93],[.62,.45,.92]):
    omr.TH[:]=t
    f=io.StringIO()
    with contextlib.redirect_stdout(f): R=bench.main()
    print(t,{k:round(R[k]['F1'],3) for k in R if k.startswith('ALL') and k.endswith('dev')})
